using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: AssemblyInformationalVersion("1.0.0")]

internal sealed class StudioWindow : Form
{
    private readonly WebView2 webView = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(32, 38, 47) };
    private readonly string projectFolder;
    private readonly string appData;
    private readonly string smokeFile;
    private string projectPath;

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    protected override void OnHandleCreated(EventArgs args)
    {
        base.OnHandleCreated(args);
        int dark = 1;
        DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
        int caption = 0x00403429;
        DwmSetWindowAttribute(Handle, 35, ref caption, sizeof(int));
    }

    [STAThread]
    private static void Main(string[] arguments)
    {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var executableFolder = AppDomain.CurrentDomain.BaseDirectory;
        var workspaceFile = Path.Combine(executableFolder, "Workspace.txt");
        string folder = arguments.Length > 0 ? arguments[0] : File.Exists(workspaceFile)
            ? File.ReadAllText(workspaceFile).Trim()
            : Path.Combine(executableFolder, "UI");
        Application.Run(new StudioWindow(folder, arguments.Length > 1 ? arguments[1] : null));
    }

    private StudioWindow(string projectFolder, string smokeFile)
    {
        this.projectFolder = projectFolder;
        this.smokeFile = smokeFile;
        var executableFolder = AppDomain.CurrentDomain.BaseDirectory;
        appData = File.Exists(Path.Combine(executableFolder, "Workspace.txt"))
            ? Path.Combine(executableFolder, "WebView")
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SRS Studio", "WebView");
        Text = "SRS Studio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.Dpi;
        var available = Screen.FromPoint(Cursor.Position).WorkingArea;
        Size = new Size((int)(available.Width * 0.89), (int)(available.Height * 0.89));
        MinimumSize = new Size(Math.Min(540, available.Width), Math.Min(400, available.Height));
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(32, 38, 47);
        Controls.Add(webView);
        Shown += Start;
    }

    private async void Start(object sender, EventArgs args)
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(null, appData);
            await webView.EnsureCoreWebView2Async(environment);
            var browser = webView.CoreWebView2;
            browser.Settings.AreDefaultContextMenusEnabled = false;
            browser.SetVirtualHostNameToFolderMapping(
                "srs-studio.local", projectFolder, CoreWebView2HostResourceAccessKind.DenyCors);
            browser.WebMessageReceived += HandleSave;
            browser.NavigationCompleted += async (source, result) =>
            {
                if (smokeFile == null) return;
                var page = result.IsSuccess
                    ? await browser.ExecuteScriptAsync(
                        "actions.switch(); project.cards.push({id:'test',name:'Ein langer Kartenname für den Fenstertest',type:'Piano',symbol:'piano',key:'A'}); render();" +
                        "const cardImage=document.querySelector('.card-main svg'); const type=document.querySelector('.card-main span');" +
                        "const file=document.querySelector('#menus details'); file.open=true; const item=file.querySelector('.dropdown button'); const r=item.getBoundingClientRect();" +
                        "JSON.stringify({title:document.title,view:document.getElementById('switch').textContent," +
                        "capture:typeof navigator.mediaDevices.getDisplayMedia,menuLine:getComputedStyle(document.querySelector('.toolbar summary')).borderBottomWidth," +
                        "cardLine:getComputedStyle(document.querySelector('.card')).borderRightWidth,separate:type.getBoundingClientRect().bottom<=cardImage.getBoundingClientRect().top," +
                        "fileAboveSidebar:item.contains(document.elementFromPoint(r.left+6,r.top+6)),settingsVisible:document.getElementById('global-settings').getBoundingClientRect().width>0})")
                    : result.WebErrorStatus.ToString();
                File.WriteAllText(smokeFile, page);
                Close();
            };
            browser.Navigate("https://srs-studio.local/index.html");
        }
        catch (Exception error)
        {
            if (smokeFile != null) File.WriteAllText(smokeFile, error.ToString());
            else MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private void HandleSave(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        var message = args.TryGetWebMessageAsString();
        if (message == "resetProject")
        {
            projectPath = null;
            return;
        }
        var firstLine = message.IndexOf('\n');
        if (firstLine < 0) return;
        var prefix = message.IndexOf(':');
        if (prefix < 0 || prefix > firstLine) return;
        var command = message.Substring(0, prefix);
        if (command != "save" && command != "saveAs") return;
        var name = Path.GetFileName(message.Substring(prefix + 1, firstLine - prefix - 1));
        var extension = Path.GetExtension(name);
        if (extension != ".srs" && extension != ".wav") return;
        if (command == "save" && extension == ".srs" && projectPath != null &&
            Path.GetFileName(projectPath).Equals(name, StringComparison.OrdinalIgnoreCase))
        {
            WriteFile(projectPath, message.Substring(firstLine + 1));
            return;
        }
        using (var picker = new SaveFileDialog())
        {
            picker.FileName = name;
            picker.DefaultExt = extension;
            picker.Filter = extension == ".srs" ? "SRS-Projekt|*.srs" : "WAV-Audio|*.wav";
            if (picker.ShowDialog(this) != DialogResult.OK)
            {
                webView.CoreWebView2.PostWebMessageAsString("Speichern abgebrochen");
                return;
            }
            WriteFile(picker.FileName, message.Substring(firstLine + 1));
        }
    }
    
    private void WriteFile(string path, string encoded)
    {
        try
        {
            File.WriteAllBytes(path, Convert.FromBase64String(encoded));
            if (Path.GetExtension(path) == ".srs") projectPath = path;
            webView.CoreWebView2.PostWebMessageAsString("Gespeichert: " + Path.GetFileName(path));
        }
        catch (Exception error)
        {
            webView.CoreWebView2.PostWebMessageAsString(error.Message);
        }
    }
}
