using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: AssemblyInformationalVersion("1.0.0")]

internal static class Installer
{
    private const string Product = "SRS Studio";
    private const string Version = "1.0.0";
    private const string Registration = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\SRS Studio";
    private static readonly string Root = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Product);
    private static readonly string ApplicationFolder = Path.Combine(Root, "Application");
    private static readonly string AppPath = Path.Combine(ApplicationFolder, Product + ".exe");
    private static readonly string ShortcutPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Programs), Product + ".lnk");
    private static readonly string Uninstaller = Path.Combine(Root, "SRS Studio Setup.exe");

    [STAThread]
    private static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        bool test = args.Length == 2 && args[0] == "--extract-for-test";
        try
        {
            if (test)
            {
                InstallFiles(Path.GetFullPath(args[1]));
                return 0;
            }
            bool uninstall = args.Length == 1 && args[0] == "--uninstall";
            string prompt = uninstall
                ? "SRS Studio deinstallieren? Deine Projektdateien und Einstellungen bleiben erhalten."
                : Product + " " + Version + " für dein Windows-Konto installieren?";
            if (MessageBox.Show(prompt, Product, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 0;
            CheckAppClosed();
            if (uninstall)
            {
                Uninstall();
                MessageBox.Show("SRS Studio wurde deinstalliert.", Product);
                return 0;
            }

            InstallFiles(ApplicationFolder);
            File.Copy(Application.ExecutablePath, Uninstaller, true);
            CreateShortcut();
            Register();
            if (MessageBox.Show("SRS Studio " + Version + " wurde installiert. Jetzt öffnen?",
                    Product, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Process.Start(AppPath);
            return 0;
        }
        catch (Exception error)
        {
            if (test) File.WriteAllText(args[1] + ".error.txt", error.ToString());
            else MessageBox.Show(error.Message, Product, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static void CheckAppClosed()
    {
        foreach (var other in Process.GetProcessesByName(Product))
        {
            using (other)
            {
                if (string.Equals(other.MainModule.FileName, AppPath, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Schließe SRS Studio und starte das Setup erneut.");
            }
        }
    }

    private static void InstallFiles(string destination)
    {
        string parent = Path.GetDirectoryName(destination);
        Directory.CreateDirectory(parent);
        var temporary = Path.Combine(parent, "setup-" + Guid.NewGuid().ToString("N"));
        var previous = temporary + "-previous";
        Directory.CreateDirectory(temporary);
        try
        {
            using (Stream payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("SrsPayload"))
            using (var archive = new ZipArchive(payload, ZipArchiveMode.Read))
                archive.ExtractToDirectory(temporary);
            if (Directory.Exists(destination)) Directory.Move(destination, previous);
            try
            {
                Directory.Move(temporary, destination);
            }
            catch
            {
                if (Directory.Exists(previous)) Directory.Move(previous, destination);
                throw;
            }
            if (Directory.Exists(previous)) Directory.Delete(previous, true);
        }
        finally
        {
            if (Directory.Exists(temporary)) Directory.Delete(temporary, true);
        }
    }

    private static void CreateShortcut()
    {
        Type type = Type.GetTypeFromProgID("WScript.Shell", true);
        dynamic shell = Activator.CreateInstance(type);
        dynamic shortcut = shell.CreateShortcut(ShortcutPath);
        try
        {
            shortcut.TargetPath = AppPath;
            shortcut.WorkingDirectory = ApplicationFolder;
            shortcut.Description = "SRS Studio " + Version;
            shortcut.IconLocation = AppPath + ",0";
            shortcut.Save();
        }
        finally
        {
            Marshal.FinalReleaseComObject(shortcut);
            Marshal.FinalReleaseComObject(shell);
        }
    }

    private static void Register()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(Registration))
        {
            key.SetValue("DisplayName", Product);
            key.SetValue("DisplayVersion", Version);
            key.SetValue("DisplayIcon", AppPath);
            key.SetValue("InstallLocation", ApplicationFolder);
            key.SetValue("UninstallString", "\"" + Uninstaller + "\" --uninstall");
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
    }

    private static void Uninstall()
    {
        if (Directory.Exists(ApplicationFolder)) Directory.Delete(ApplicationFolder, true);
        if (File.Exists(ShortcutPath)) File.Delete(ShortcutPath);
        Registry.CurrentUser.DeleteSubKeyTree(Registration, false);
        if (File.Exists(Uninstaller))
        {
            string cleanup = "Start-Sleep -Seconds 2; Remove-Item -LiteralPath '" + Uninstaller.Replace("'", "''") + "' -Force";
            string encoded = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(cleanup));
            Process.Start(new ProcessStartInfo("powershell.exe", "-NoProfile -WindowStyle Hidden -EncodedCommand " + encoded)
            {
                CreateNoWindow = true,
                UseShellExecute = false
            });
        }
    }
}
