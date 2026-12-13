using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

// Trusted transport only. The caller owns definition validation and effect authority.
internal static class WorkerSupervisor
{
    private const uint CreateSuspended = 0x4, DetachedProcess = 0x8, ExtendedStartup = 0x80000;
    private const uint JobKillOnClose = 0x2000, JobProcessMemory = 0x100, JobOneProcess = 8, JobProcessTime = 2;
    private const int Budget = 64, Cancelled = 65, Unavailable = 66;
    private static readonly IntPtr Null = IntPtr.Zero;

    [StructLayout(LayoutKind.Sequential)] private struct SecurityAttributes { public int size; public IntPtr descriptor; public int inherit; }
    [StructLayout(LayoutKind.Sequential)] private struct SecurityCapabilities { public IntPtr sid, capabilities; public uint count, reserved; }
    [StructLayout(LayoutKind.Sequential)] private struct Startup {
        public uint size; public IntPtr reserved, desktop, title; public uint x, y, width, height, columns, rows, fill, flags;
        public ushort show, reservedBytes; public IntPtr data, stdin, stdout, stderr;
    }
    [StructLayout(LayoutKind.Sequential)] private struct ExtendedInfo { public Startup startup; public IntPtr attributes; }
    [StructLayout(LayoutKind.Sequential)] private struct Child { public IntPtr process, thread; public uint pid, tid; }
    [StructLayout(LayoutKind.Sequential)] private struct JobBasic {
        public long processTime, jobTime; public uint flags; public UIntPtr min, max;
        public uint processCount; public UIntPtr affinity; public uint priority, scheduling;
    }
    [StructLayout(LayoutKind.Sequential)] private struct JobLimits {
        public JobBasic basic; public ulong reads, writes, other, readBytes, writeBytes, otherBytes;
        public UIntPtr processMemory, jobMemory, peakProcess, peakJob;
    }
    [StructLayout(LayoutKind.Sequential)] private struct GenericMapping { public uint read, write, execute, all; }

    [DllImport("userenv", CharSet=CharSet.Unicode, ExactSpelling=true)] private static extern int CreateAppContainerProfile(string name, string display, string description, IntPtr caps, uint count, out IntPtr sid);
    [DllImport("userenv", CharSet=CharSet.Unicode, ExactSpelling=true)] private static extern int DeleteAppContainerProfile(string name);
    [DllImport("advapi32")] private static extern IntPtr FreeSid(IntPtr sid);
    [DllImport("advapi32", SetLastError=true)] private static extern bool OpenProcessToken(IntPtr process, uint access, out SafeFileHandle token);
    [DllImport("advapi32", SetLastError=true)] private static extern bool GetTokenInformation(SafeFileHandle token, uint kind, IntPtr buffer, uint bytes, out uint needed);
    [DllImport("advapi32", SetLastError=true)] private static extern bool DuplicateToken(SafeFileHandle token, int level, out SafeFileHandle impersonation);
    [DllImport("advapi32", SetLastError=true)] private static extern bool AccessCheck(byte[] descriptor, SafeFileHandle token, uint requested, ref GenericMapping mapping, byte[] privileges, ref uint size, out uint granted, out bool allowed);
    [DllImport("advapi32")] private static extern bool EqualSid(IntPtr a, IntPtr b);
    [DllImport("advapi32")] private static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
    [DllImport("advapi32")] private static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);
    [DllImport("kernel32", SetLastError=true)] private static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, uint flags, ref IntPtr bytes);
    [DllImport("kernel32", SetLastError=true)] private static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, UIntPtr bytes, IntPtr previous, IntPtr returned);
    [DllImport("kernel32")] private static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32", SetLastError=true)] private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32", SetLastError=true)] private static extern bool SetInformationJobObject(SafeFileHandle job, int kind, ref JobLimits value, uint bytes);
    [DllImport("kernel32", SetLastError=true)] private static extern bool QueryInformationJobObject(SafeFileHandle job, int kind, out JobLimits value, uint bytes, out uint needed);
    [DllImport("kernel32", SetLastError=true)] private static extern bool IsProcessInJob(IntPtr process, SafeFileHandle job, out bool member);
    [DllImport("kernel32", SetLastError=true)] private static extern bool TerminateJobObject(SafeFileHandle job, uint code);
    [DllImport("kernel32", SetLastError=true)] private static extern bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, ref SecurityAttributes attributes, uint bytes);
    [DllImport("kernel32", SetLastError=true)] private static extern bool SetHandleInformation(SafeFileHandle handle, uint mask, uint value);
    [DllImport("kernel32", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true)]
    private static extern bool CreateProcessW(string app, StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes, bool inherit, uint flags, IntPtr env, string directory, ref ExtendedInfo startup, out Child child);
    [DllImport("kernel32", SetLastError=true)] private static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32", SetLastError=true)] private static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
    [DllImport("kernel32", SetLastError=true)] private static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32")] private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32", SetLastError=true)] private static extern bool SetDefaultDllDirectories(uint flags);
    [DllImport("kernel32")] private static extern uint SetErrorMode(uint mode);

    private static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }
    private static void Require(bool ok) { if (!ok) throw new InvalidOperationException(); }

    private sealed class Attributes : IDisposable
    {
        private readonly System.Collections.Generic.List<IntPtr> values = new System.Collections.Generic.List<IntPtr>();
        public readonly IntPtr Pointer;
        public Attributes(int count)
        {
            IntPtr size = Null;
            Require(!InitializeProcThreadAttributeList(Null, count, 0, ref size) && Marshal.GetLastWin32Error()==122 && size.ToInt64()>0);
            Pointer = Marshal.AllocHGlobal(size);
            if (!InitializeProcThreadAttributeList(Pointer, count, 0, ref size)) {
                int error = Marshal.GetLastWin32Error(); Marshal.FreeHGlobal(Pointer); throw new Win32Exception(error);
            }
        }
        public void Add<T>(int id, T value) where T : struct
        {
            int size = Marshal.SizeOf(typeof(T));
            IntPtr address = Marshal.AllocHGlobal(size);
            values.Add(address);
            Marshal.StructureToPtr(value, address, false);
            Check(UpdateProcThreadAttribute(Pointer, 0, new IntPtr(id), address, new UIntPtr((uint)size), Null, Null));
        }
        public void Dispose()
        {
            DeleteProcThreadAttributeList(Pointer);
            foreach (var value in values) Marshal.FreeHGlobal(value);
            Marshal.FreeHGlobal(Pointer);
        }
    }
    [StructLayout(LayoutKind.Sequential)] private struct PipeHandles { public IntPtr stdin, stdout; }

    private static T ReadToken<T>(SafeFileHandle token, uint kind, Func<IntPtr,T> read)
    {
        uint bytes;
        Require(!GetTokenInformation(token, kind, Null, 0, out bytes) && Marshal.GetLastWin32Error()==122 && bytes>0);
        var buffer = Marshal.AllocHGlobal((int)bytes);
        try { Check(GetTokenInformation(token,kind,buffer,bytes,out bytes)); return read(buffer); }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    private static bool EffectiveAccess(SafeFileHandle token, string user, string group)
    {
        var acl = new RawSecurityDescriptor("O:SYG:SYD:(A;;0x1;;;" + user + ")(A;;0x1;;;" + group + ")");
        var bytes = new byte[acl.BinaryLength];
        acl.GetBinaryForm(bytes, 0);
        var mapping = new GenericMapping {read=1, write=2, execute=4, all=7};
        var privileges = new byte[1024];
        uint available=(uint)privileges.Length, granted;
        bool allowed;
        Check(AccessCheck(bytes,token,1,ref mapping,privileges,ref available,out granted,out allowed));
        return allowed && granted==1;
    }

    private static void VerifyChild(Child child, SafeFileHandle job, IntPtr sid)
    {
        bool member;
        Check(IsProcessInJob(child.process,job,out member)); Require(member);
        SafeFileHandle token;
        Check(OpenProcessToken(child.process,10,out token));
        using (token) {
            var low = ReadToken(token,25,buffer => {
                var label = Marshal.ReadIntPtr(buffer);
                var count = Marshal.ReadByte(GetSidSubAuthorityCount(label));
                return count>0 && Marshal.ReadInt32(GetSidSubAuthority(label,(uint)count-1))==4096;
            });
            Require(low && ReadToken(token,29,buffer=>Marshal.ReadInt32(buffer))==1 &&
                ReadToken(token,30,buffer=>Marshal.ReadInt32(buffer))==0 &&
                ReadToken(token,31,buffer=>EqualSid(Marshal.ReadIntPtr(buffer),sid)));
            SafeFileHandle impersonation;
            Check(DuplicateToken(token,2,out impersonation));
            using (impersonation)
            using (var identity = WindowsIdentity.GetCurrent()) {
                string user=identity.User.Value;
                Require(!EffectiveAccess(impersonation,user,"S-1-15-2-1") &&
                    EffectiveAccess(impersonation,user,"S-1-15-2-2") &&
                    EffectiveAccess(impersonation,user,new SecurityIdentifier(sid).Value));
            }
        }
    }

    private static void GrantRead(string path, FileSystemAccessRule rule)
    {
        if (Directory.Exists(path)) {
            var acl = Directory.GetAccessControl(path); acl.AddAccessRule(rule); Directory.SetAccessControl(path,acl);
        } else {
            var acl = File.GetAccessControl(path); acl.AddAccessRule(rule); File.SetAccessControl(path,acl);
        }
    }

    private static void RejectReparsePoints(string path)
    {
        for (string entry=path; !String.IsNullOrEmpty(entry); entry=Path.GetDirectoryName(entry))
            Require((File.GetAttributes(entry)&FileAttributes.ReparsePoint)==0);
    }

    // Standard Windows argv quoting. The supervisor always calls a fixed executable directly.
    private static string Quote(string argument)
    {
        var result = new StringBuilder("\"");
        int slashes=0;
        foreach (char value in argument) {
            if (value=='\\') { ++slashes; continue; }
            result.Append('\\',value=='"' ? slashes*2+1 : slashes).Append(value);
            slashes=0;
        }
        return result.Append('\\',slashes*2).Append('"').ToString();
    }

    private static byte[] ReadInput(Stream stream, int length)
    {
        var bytes = new byte[length];
        int offset = 0;
        while (offset < bytes.Length) {
            int read = stream.Read(bytes,offset,bytes.Length-offset);
            if (read==0) throw new EndOfStreamException();
            offset += read;
        }
        return bytes;
    }

    private static byte[] ReadOutput(SafeFileHandle handle, int limit)
    {
        using (var stream=new FileStream(handle,FileAccess.Read))
        using (var bytes=new MemoryStream()) {
            var buffer = new byte[4096];
            int count;
            while ((count=stream.Read(buffer,0,buffer.Length))!=0) {
                if (count>limit-bytes.Length) throw new OverflowException();
                bytes.Write(buffer,0,count);
            }
            return bytes.ToArray();
        }
    }

    private static byte[] Run(SafeFileHandle job, IntPtr sid, string engine, string guest,
        string source, byte[] payload, Task cancellation, int wallMs, ulong wasmMemory, int messageBytes,
        Stopwatch clock)
    {
        var child = new Child();
        var pipe = new SecurityAttributes {size=Marshal.SizeOf(typeof(SecurityAttributes)),inherit=1};
        SafeFileHandle childIn, parentIn;
        Check(CreatePipe(out childIn,out parentIn,ref pipe,4096));
        using (childIn) using (parentIn) {
            SafeFileHandle parentOut, childOut;
            Check(CreatePipe(out parentOut,out childOut,ref pipe,4096));
            using (parentOut) using (childOut) using (var attrs=new Attributes(6)) {
                Check(SetHandleInformation(parentIn,1,0));
                Check(SetHandleInformation(parentOut,1,0));
                attrs.Add(0x20002,new PipeHandles {stdin=childIn.DangerousGetHandle(),stdout=childOut.DangerousGetHandle()});
                attrs.Add(0x20009,new SecurityCapabilities {sid=sid});
                attrs.Add(0x2000D,job.DangerousGetHandle());
                attrs.Add(0x2000E,1u); // Block child process creation.
                attrs.Add(0x2000F,1u); // Opt out of ALL APPLICATION PACKAGES.
                attrs.Add(0x20007,0x0000001000000000UL); // Block native dynamic code in the Pulley interpreter.
                var start=new ExtendedInfo {attributes=attrs.Pointer,startup=new Startup {
                    size=(uint)Marshal.SizeOf(typeof(ExtendedInfo)),flags=0x100,
                    stdin=childIn.DangerousGetHandle(),stdout=childOut.DangerousGetHandle(),stderr=childOut.DangerousGetHandle()
                }};
                // Only trusted source goes in argv. Generated programs and film notes cross stdin.
                var commandLine = new StringBuilder(Quote(engine)+" run --target pulley64 --allow-precompiled -C cache=n "+
                    "-S inherit-network=n -S inherit-env=n -S inherit-stderr=n -W max-memory-size="+wasmMemory+" "+
                    Quote(guest)+" --std -e "+Quote(source));
                try {
                    Check(CreateProcessW(engine,commandLine,Null,Null,true,CreateSuspended|DetachedProcess|ExtendedStartup,Null,null,ref start,out child));
                    childIn.Dispose(); childOut.Dispose();
                    VerifyChild(child,job,sid);
                    if(cancellation.IsCompleted) throw new OperationCanceledException();
                    if(clock.ElapsedMilliseconds>=wallMs) throw new TimeoutException();
                    var receive=Task.Run(()=>ReadOutput(parentOut,messageBytes));
                    var send=Task.Run(()=>{using(var stream=new FileStream(parentIn,FileAccess.Write)) stream.Write(payload,0,payload.Length);});
                    Require(ResumeThread(child.thread)==1);
                    while (WaitForSingleObject(child.process,10)==258) {
                        if (cancellation.IsCompleted) throw new OperationCanceledException();
                        if (clock.ElapsedMilliseconds>=wallMs) throw new TimeoutException();
                        if (receive.IsFaulted) receive.GetAwaiter().GetResult();
                        if (send.IsFaulted) send.GetAwaiter().GetResult();
                    }
                    uint exit;
                    Check(GetExitCodeProcess(child.process,out exit));
                    if (cancellation.IsCompleted) throw new OperationCanceledException();
                    if (clock.ElapsedMilliseconds>=wallMs) throw new TimeoutException();
                    Require(exit==0);
                    return receive.GetAwaiter().GetResult();
                } finally {
                    if (child.process!=Null) {
                        if (WaitForSingleObject(child.process,0)!=0) {
                            TerminateJobObject(job,Cancelled);
                            if(WaitForSingleObject(child.process,1000)!=0) job.Dispose();
                        }
                        CloseHandle(child.process); CloseHandle(child.thread);
                    }
                }
            }
        }
    }

    private static int Main(string[] args)
    {
        var time=Stopwatch.StartNew();
        string profile="tori.stage04."+Guid.NewGuid().ToString("N");
        IntPtr sid=Null;
        bool profileCreated=false;
        int result=Unavailable;
        byte[] reply=null;
        try {
            SetErrorMode(0x8003);
            Check(SetDefaultDllDirectories(0x800)); // The supervisor imports OS libraries from System32.
            Require(args.Length==7 && IntPtr.Size==8);
            string root=Path.GetFullPath(args[0]);
            Require(Path.GetFileName(root).StartsWith("tori-stage04-worker-",StringComparison.Ordinal));
            string assets=Path.Combine(root,"runtime"), engine=Path.Combine(assets,"wasmtime.exe"), guest=Path.Combine(assets,"guest.cwasm");
            RejectReparsePoints(engine); RejectReparsePoints(guest);
            int requestBytes=int.Parse(args[1]), messageBytes=int.Parse(args[2]), wallMs=int.Parse(args[3]);
            long cpuTime=checked(long.Parse(args[4])*TimeSpan.TicksPerSecond);
            var commitBytes=new UIntPtr(ulong.Parse(args[5]));
            ulong wasmMemory=ulong.Parse(args[6]);
            Require(requestBytes>0 && messageBytes>0 && wallMs>0 && cpuTime>0 && wasmMemory>0 && commitBytes.ToUInt64()>=wasmMemory);
            Stream stdin=Console.OpenStandardInput();
            int sourceBytes=BitConverter.ToInt32(ReadInput(stdin,4),0);
            Require(sourceBytes>0 && sourceBytes<32767); // Win32 CreateProcess has a command-line limit.
            string source=new UTF8Encoding(false,true).GetString(ReadInput(stdin,sourceBytes));
            byte[] payload=ReadInput(stdin,requestBytes);
            var cancel=Task.Run(()=>stdin.ReadByte());
            Require(CreateAppContainerProfile(profile,profile,"Disposable Tori typed worker",Null,0,out sid)==0 && sid!=Null);
            profileCreated=true;
            var readOnly=new FileSystemAccessRule(new SecurityIdentifier(sid),FileSystemRights.ReadAndExecute,AccessControlType.Allow);
            GrantRead(assets,readOnly); GrantRead(engine,readOnly); GrantRead(guest,readOnly);
            using (var job=CreateJobObject(Null,null)) {
                Check(!job.IsInvalid);
                var desired=new JobLimits {
                    basic=new JobBasic {flags=JobKillOnClose|JobProcessMemory|JobOneProcess|JobProcessTime,processCount=1,processTime=cpuTime},
                    processMemory=commitBytes
                };
                uint size=(uint)Marshal.SizeOf(typeof(JobLimits)), needed;
                JobLimits enforced;
                Check(SetInformationJobObject(job,9,ref desired,size));
                Check(QueryInformationJobObject(job,9,out enforced,size,out needed));
                Require(enforced.basic.flags==desired.basic.flags && enforced.basic.processCount==1 &&
                    enforced.basic.processTime==cpuTime && enforced.processMemory==commitBytes);
                reply=Run(job,sid,engine,guest,source,payload,cancel,wallMs,wasmMemory,messageBytes,time);
            }
            result=0;
        } catch (OperationCanceledException) { result=Cancelled; }
          catch (OverflowException) { result=Budget; }
          catch (TimeoutException) { result=Budget; }
          catch (Exception error) {
              var win32=error as Win32Exception;
              Console.Error.WriteLine(win32==null ? error.GetType().Name : "Win32 "+win32.NativeErrorCode);
          }
        finally {
            if (profileCreated && DeleteAppContainerProfile(profile)!=0) result=Unavailable;
            if (sid!=Null) FreeSid(sid);
        }
        if (result==0) Console.OpenStandardOutput().Write(reply,0,reply.Length);
        return result;
    }
}
