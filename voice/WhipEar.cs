// WhipEar: listens on the microphone for a spoken word (Windows speech
// recognition) and for hand claps (the sharp burst that dies away within a
// tenth of a second), and queues what it heard for whip-voice.ps1.
//
// Compiled by whip-voice.ps1 with Add-Type, so it sticks to C# 5 and the
// .NET Framework that comes with Windows.

using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Speech.Recognition;
using System.Text.RegularExpressions;
using System.Threading;

public static class WhipEar
{
    [StructLayout(LayoutKind.Sequential)]
    private struct WaveFormat
    {
        public ushort Tag;
        public ushort Channels;
        public uint SamplesPerSec;
        public uint AvgBytesPerSec;
        public ushort BlockAlign;
        public ushort BitsPerSample;
        public ushort Size;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WaveHeader
    {
        public IntPtr Data;
        public uint BufferLength;
        public uint BytesRecorded;
        public IntPtr User;
        public uint Flags;
        public uint Loops;
        public IntPtr Next;
        public IntPtr Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct LastInput
    {
        public uint Size;
        public uint Time;
    }

    [DllImport("winmm.dll")] private static extern int waveInOpen(out IntPtr handle, int device, ref WaveFormat format, IntPtr callback, IntPtr instance, int flags);
    [DllImport("winmm.dll")] private static extern int waveInPrepareHeader(IntPtr handle, IntPtr header, int size);
    [DllImport("winmm.dll")] private static extern int waveInUnprepareHeader(IntPtr handle, IntPtr header, int size);
    [DllImport("winmm.dll")] private static extern int waveInAddBuffer(IntPtr handle, IntPtr header, int size);
    [DllImport("winmm.dll")] private static extern int waveInStart(IntPtr handle);
    [DllImport("winmm.dll")] private static extern int waveInReset(IntPtr handle);
    [DllImport("winmm.dll")] private static extern int waveInClose(IntPtr handle);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LastInput info);

    private const int Rate = 16000;
    private const int FrameSamples = 160;   // 10 ms
    private const int BufferSamples = 800;  // 50 ms
    private const int BufferCount = 8;
    private const uint Done = 1;

    private static readonly ConcurrentQueue<string> heard = new ConcurrentQueue<string>();
    private static volatile bool isRunning;
    private static Thread listener;
    private static IntPtr device = IntPtr.Zero;
    private static IntPtr[] headers = new IntPtr[0];
    private static IntPtr[] buffers = new IntPtr[0];
    private static SpeechRecognitionEngine engine;

    // How loud a clap's peak must be, 0 to 1 of the microphone's full scale.
    public static double ClapLevel = 0.3;
    // 1: one clap; 2: two claps in quick succession.
    public static int ClapsNeeded = 1;

    // The next thing heard ("word 0.91", "clap 0.42"), or null.
    public static string Next()
    {
        string item;
        return heard.TryDequeue(out item) ? item : null;
    }

    // Milliseconds since the last key press or mouse move anywhere.
    public static int IdleMs()
    {
        LastInput info = new LastInput();
        info.Size = (uint)Marshal.SizeOf(typeof(LastInput));
        return GetLastInputInfo(ref info) ? unchecked(Environment.TickCount - (int)info.Time) : int.MaxValue;
    }

    // Whether the window in front belongs to the Claude app.
    public static bool ClaudeInFront()
    {
        uint processId;
        GetWindowThreadProcessId(GetForegroundWindow(), out processId);

        try
        {
            return Process.GetProcessById((int)processId).ProcessName.StartsWith("claude", StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception)
        {
            return false;
        }
    }

    // Starts listening for the word; returns what went wrong, or null.
    public static string StartSpeech(string word, double minConfidence)
    {
        try
        {
            engine = new SpeechRecognitionEngine();
        }
        catch (Exception)
        {
            try
            {
                engine = new SpeechRecognitionEngine(new CultureInfo("en-US"));
            }
            catch (Exception problem)
            {
                return "Windows speech recognition isn't available: " + problem.Message;
            }
        }

        try
        {
            engine.SetInputToDefaultAudioDevice();
        }
        catch (Exception problem)
        {
            return "No microphone for speech: " + problem.Message;
        }

        // The word itself, and ordinary dictation beside it so other speech is
        // heard as other words instead of being forced into the trigger word.
        Grammar command = new Grammar(new GrammarBuilder(word));
        command.Priority = 10;
        engine.LoadGrammar(command);

        try
        {
            engine.LoadGrammar(new DictationGrammar());
        }
        catch (Exception)
        {
            // Some Windows languages have no dictation; the word alone still works.
        }

        Regex pattern = new Regex("^\\s*" + Regex.Escape(word) + "[\\s.,!?]*$", RegexOptions.IgnoreCase);
        engine.SpeechRecognized += delegate(object sender, SpeechRecognizedEventArgs e)
        {
            if (pattern.IsMatch(e.Result.Text) && e.Result.Confidence >= minConfidence)
            {
                heard.Enqueue("word " + e.Result.Confidence.ToString("0.00", CultureInfo.InvariantCulture));
            }
        };
        engine.RecognizeAsync(RecognizeMode.Multiple);

        return null;
    }

    // Starts listening for claps; returns what went wrong, or null.
    public static string StartClaps()
    {
        WaveFormat format = new WaveFormat();
        format.Tag = 1; // PCM
        format.Channels = 1;
        format.SamplesPerSec = Rate;
        format.BitsPerSample = 16;
        format.BlockAlign = 2;
        format.AvgBytesPerSec = Rate * 2;

        int result = waveInOpen(out device, -1, ref format, IntPtr.Zero, IntPtr.Zero, 0);

        if (result != 0)
        {
            device = IntPtr.Zero;
            return "Couldn't open the microphone to hear claps (error " + result + ").";
        }

        int headerSize = Marshal.SizeOf(typeof(WaveHeader));
        headers = new IntPtr[BufferCount];
        buffers = new IntPtr[BufferCount];

        for (int i = 0; i < BufferCount; i++)
        {
            buffers[i] = Marshal.AllocHGlobal(BufferSamples * 2);
            headers[i] = Marshal.AllocHGlobal(headerSize);
            WaveHeader header = new WaveHeader();
            header.Data = buffers[i];
            header.BufferLength = (uint)(BufferSamples * 2);
            Marshal.StructureToPtr(header, headers[i], false);
            waveInPrepareHeader(device, headers[i], headerSize);
            waveInAddBuffer(device, headers[i], headerSize);
        }

        isRunning = true;
        listener = new Thread(Listen);
        listener.IsBackground = true;
        listener.Start();
        waveInStart(device);

        return null;
    }

    public static void Stop()
    {
        isRunning = false;

        if (listener != null)
        {
            listener.Join(1000);
            listener = null;
        }

        if (device != IntPtr.Zero)
        {
            int headerSize = Marshal.SizeOf(typeof(WaveHeader));
            waveInReset(device);

            foreach (IntPtr header in headers)
            {
                waveInUnprepareHeader(device, header, headerSize);
            }

            waveInClose(device);
            device = IntPtr.Zero;
        }

        foreach (IntPtr block in headers) Marshal.FreeHGlobal(block);
        foreach (IntPtr block in buffers) Marshal.FreeHGlobal(block);
        headers = new IntPtr[0];
        buffers = new IntPtr[0];

        if (engine != null)
        {
            engine.RecognizeAsyncCancel();
            engine.Dispose();
            engine = null;
        }
    }

    // Takes each filled buffer in turn, feeds the detector and hands it back.
    private static void Listen()
    {
        int headerSize = Marshal.SizeOf(typeof(WaveHeader));
        int flagsAt = (int)Marshal.OffsetOf(typeof(WaveHeader), "Flags");
        int recordedAt = (int)Marshal.OffsetOf(typeof(WaveHeader), "BytesRecorded");
        short[] samples = new short[BufferSamples];
        ClapDetector detector = new ClapDetector();
        int next = 0;

        while (isRunning)
        {
            IntPtr header = headers[next];

            if ((Marshal.ReadInt32(header, flagsAt) & Done) == 0)
            {
                Thread.Sleep(5);
                continue;
            }

            int count = Math.Min(BufferSamples, Marshal.ReadInt32(header, recordedAt) / 2);
            Marshal.Copy(buffers[next], samples, 0, count);
            detector.Feed(samples, count);

            waveInUnprepareHeader(device, header, headerSize);
            Marshal.WriteInt32(header, flagsAt, 0);
            Marshal.WriteInt32(header, recordedAt, 0);

            if (isRunning)
            {
                waveInPrepareHeader(device, header, headerSize);
                waveInAddBuffer(device, header, headerSize);
            }

            next = (next + 1) % BufferCount;
        }
    }

    // Hears a clap as a frame much louder than the room and than the frame
    // before it (a sharp start), whose loudness falls to a quarter within
    // 120 ms (a quick end). Speech and music stay loud for longer.
    public sealed class ClapDetector
    {
        private readonly short[] frame = new short[FrameSamples];
        private int filled;
        private long frames;
        private double room = 0.01;
        private double previous;
        private double candidate;
        private double candidatePeak;
        private int sinceCandidate = -1;
        private int quiet;
        private long lastClapAt = -100000;
        private long lastFiredAt = -100000;

        // Called with each clap or pair of claps heard, and the clap's peak level.
        public Action<double> OnClap = delegate(double level)
        {
            heard.Enqueue("clap " + level.ToString("0.00", CultureInfo.InvariantCulture));
        };

        public void Feed(short[] samples, int count)
        {
            for (int i = 0; i < count; i++)
            {
                frame[filled++] = samples[i];

                if (filled == FrameSamples)
                {
                    Step();
                    filled = 0;
                }
            }
        }

        private void Step()
        {
            frames++;
            long now = frames * 10;
            double sum = 0;
            double peak = 0;

            for (int i = 0; i < FrameSamples; i++)
            {
                double value = frame[i] / 32768.0;
                sum += value * value;
                peak = Math.Max(peak, Math.Abs(value));
            }

            double loudness = Math.Sqrt(sum / FrameSamples);

            if (sinceCandidate >= 0)
            {
                sinceCandidate++;

                if (sinceCandidate <= 2 && loudness > candidate)
                {
                    candidate = loudness; // a clap's burst can spread over two frames
                    candidatePeak = Math.Max(candidatePeak, peak);
                }
                else if (loudness < candidate * 0.25)
                {
                    Clap(now, candidatePeak);
                    sinceCandidate = -1;
                    quiet = 15;
                }
                else if (sinceCandidate > 12)
                {
                    sinceCandidate = -1; // stayed loud: a voice or music, not a clap
                    quiet = 10;
                }
            }
            else if (quiet > 0)
            {
                quiet--;
            }
            else if (peak >= ClapLevel && loudness > room * 6 && loudness > previous * 3)
            {
                candidate = loudness;
                candidatePeak = peak;
                sinceCandidate = 0;
            }

            // Learn how loud the room is from the quiet moments only.
            if (sinceCandidate < 0 && quiet == 0)
            {
                room = Math.Max(0.002, room * 0.995 + loudness * 0.005);
            }

            previous = loudness;
        }

        private void Clap(long now, double level)
        {
            if (now - lastFiredAt < 800)
            {
                return;
            }

            long gap = now - lastClapAt;

            if (ClapsNeeded <= 1 || (gap >= 120 && gap <= 700))
            {
                lastFiredAt = now;
                lastClapAt = -100000;
                OnClap(level);
            }
            else
            {
                lastClapAt = now;
            }
        }
    }
}
