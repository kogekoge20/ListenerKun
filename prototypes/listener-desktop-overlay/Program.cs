using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Forms = System.Windows.Forms;

namespace ListenerDesktop;

static class Program
{
    [STAThread] public static void Main(string[] args)
    {
        using var single = new Mutex(true, @"Local\ResComGet.ListenerDesktopOverlay.v1", out var first);
        var active = System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners();
        if (!first || active.Any(ep => ep.Port is >= 17871 and <= 17874))
        {
            MessageBox.Show("通常版または参加サーバーが起動中か、ポート 17871～17874 が使用中です。終了後にもう一度起動してください。", "リスナー君（仮） ベータ版 v1.0.0-beta.2");
            return;
        }
        var root = FindRoot();
        // Release output is prototypes/listener-desktop-overlay/bin/Release/net6.0-windows.
        var data = Path.Combine(root, "data", "listener-desktop-overlay");
        Directory.CreateDirectory(data);
        var app = new System.Windows.Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        app.Run(new Controller(data, args.Contains("--diagnostics")));
    }
    static string FindRoot()
    {
        for(var directory=new DirectoryInfo(AppContext.BaseDirectory);directory!=null;directory=directory.Parent)
            if(File.Exists(Path.Combine(directory.FullName,"prototypes/listener-gateway/unified-service.cjs")))return directory.FullName;
        throw new DirectoryNotFoundException("キャラ用サーバーのフォルダが見つかりません。");
    }
}

sealed record Placement(int X = 0, int Y = 700, int Width = 1000, int Height = 240, double Opacity = 1, bool ExcludeCapture = true, bool AvoidCursor = true, int CursorRadius = 90, bool StampInScene = false)
{
    public void Validate()
    {
        if (X < -32768 || X > 32768 || Y < -32768 || Y > 32768 || Width < 200 || Width > 16384 || Height < 80 || Height > 16384 || !double.IsFinite(Opacity) || Opacity < .2 || Opacity > 1 || CursorRadius < 30 || CursorRadius > 300)
            throw new ArgumentException("位置・サイズ・不透明度の指定範囲を確認してください。");
    }
}

sealed class Controller : Window
{
    readonly string data; readonly bool diagnostics;
    readonly TextBox x = new(), y = new(), width = new(), height = new(), opacity = new();
    readonly CheckBox exclude = new() { Content = "画面キャプチャに映さない（OBS二重表示防止）", IsChecked = true };
    readonly CheckBox ratio = new() { Content = "幅を変更したらOBS表示と同じ比率で高さを合わせる", IsChecked = false };
    readonly CheckBox avoid = new() { Content = "手元だけ、見えているマウスカーソルを避ける", IsChecked = true };
    readonly Button test = new() { Content="表示テスト開始", Padding=new Thickness(16,8,16,8), Margin=new Thickness(4), Background=new SolidColorBrush(Color.FromRgb(37,102,84)),Foreground=Brushes.White };
    readonly CheckBox limit = new() { Content="スタンプをキャラクター範囲内に限定", VerticalAlignment=VerticalAlignment.Center,Margin=new Thickness(10,0,0,0) };
    readonly TextBox radius = new();
    readonly ComboBox screens = new(); readonly TextBlock status = new() { TextWrapping = TextWrapping.Wrap };
    readonly Button toggle = new() { Content = "手元表示をON", Padding = new Thickness(14, 9, 14, 9) };
    readonly HttpClient http = new(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(2) };
    readonly TextBlock obsStatus = new() { Text = "OBS 表示　準備前", Margin = new Thickness(12,4,4,4),
        ToolTip = "OBSのブラウザソースからの応答です。手元表示・プレビューは含みません。未応答のときは対象シーンを表示してソースを更新してください。" };
    readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(3) };
    readonly ParticipationControl participation;bool shutdownComplete;
    Overlay? overlay; Placement current; double sceneRatio = 240d / 1000; bool probing, closing;
    public Controller(string folder, bool diagnostic)
    {
        data = folder; diagnostics = diagnostic;
        Title = "リスナー君（仮） ベータ版 v1.0.0-beta.2｜配信コントロール";
        var work = SystemParameters.WorkArea;
        Width = Math.Min(1040, work.Width); Height = Math.Min(980, work.Height);
        MinWidth = Math.Min(600, Width); MinHeight = Math.Min(600, Height);
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        FontFamily = new FontFamily("Yu Gothic UI"); FontSize = 14; Background = new SolidColorBrush(Color.FromRgb(245, 247, 242));
        var area = Forms.Screen.PrimaryScreen!.Bounds;
        current = new Placement(area.Left, area.Top, area.Width, area.Height);
        string? warning = null;
        try { var file = Path.Combine(data, "settings.json"); if (File.Exists(file)) { current = JsonSerializer.Deserialize<Placement>(File.ReadAllText(file)) ?? current; current.Validate(); } }
        catch { current = new Placement(area.Left, area.Top, area.Width, area.Height); warning = "保存設定を読み込めなかったため初期位置に戻しました。"; }
        if (!Forms.Screen.AllScreens.Any(s => s.Bounds.IntersectsWith(new System.Drawing.Rectangle(current.X, current.Y, current.Width, current.Height)))) current = current with { X = area.Left, Y = area.Top, Width = area.Width, Height = area.Height };
        // Keep the shared WebView outside the tab items so focusing it cannot select a different tab.
        var shell=new DockPanel{Background=Background};Content=shell;
        var tabs=new TabControl{BorderThickness=new Thickness(0),Padding=new Thickness(0)};
        DockPanel.SetDock(tabs,Dock.Top);shell.Children.Add(tabs);
        participation=new ParticipationControl(Path.GetDirectoryName(data) is { } parent?Path.GetDirectoryName(parent)!:throw new IOException(),data,async()=>{if(!closing&&overlay==null&&Apply())await Open();},StopOverlay);
        foreach(var name in new[]{"配信・参加管理","表示設定","スタンプ管理","接続設定"})
            tabs.Items.Add(new TabItem{Header=name,Padding=new Thickness(16,7,16,7)});
        DockPanel.SetDock(obsStatus,Dock.Top);shell.Children.Add(obsStatus);
        var pages=new Grid();
        shell.Children.Add(pages);
        pages.Children.Add(participation);
        var setup=new SetupPage(data,()=>participation.CanConfigure);
        participation.SelectMode(setup.Mode);
        setup.ModeChanged+=participation.SelectMode;
        participation.ConnectionRequested+=()=>tabs.SelectedIndex=3;
        participation.PhaseChanged+=()=>{if(setup.Visibility==Visibility.Visible)setup.RefreshStatus();};
        pages.Children.Add(setup);
        void SelectPage()
        {
            var configuring=tabs.SelectedIndex==3;
            setup.Visibility=configuring?Visibility.Visible:Visibility.Collapsed;
            participation.Visibility=configuring?Visibility.Collapsed:Visibility.Visible;
            if(configuring)setup.RefreshStatus();
            else setup.ClearSecret();
            participation.ShowTab(tabs.SelectedIndex);
        }
        tabs.SelectedIndex=0;
        SelectPage();
        tabs.SelectionChanged+=(_,e)=>{if(e.Source==tabs)SelectPage();};
        LocalGuide? guide=null;
        void ShowGuide(bool activate)
        {
            if(closing)return;
            if(guide!=null){
                if(guide.WindowState==WindowState.Minimized)guide.WindowState=WindowState.Normal;
                guide.Activate();
                return;
            }
            guide=new LocalGuide(data,()=>tabs.SelectedIndex=3){Owner=this,ShowActivated=activate};
            guide.Closed+=(_,_)=>guide=null;
            guide.Show();
        }
        participation.GuideRequested+=()=>ShowGuide(true);
        void OnFirstRender(object? sender, EventArgs e)
        {
            ContentRendered-=OnFirstRender;
            if(!LocalGuide.Suppressed(data))ShowGuide(false);
        }
        ContentRendered+=OnFirstRender;
        var body=new StackPanel{Margin=new Thickness(16,8,16,0)};
        var scroll=new ScrollViewer{Content=body,VerticalScrollBarVisibility=ScrollBarVisibility.Auto};
        // Reserve space for the preview below even when the placement details are expanded.
        participation.SizeChanged+=(_,_)=>scroll.MaxHeight=Math.Max(210,participation.ActualHeight*.54);
        participation.AttachControls(scroll);
        var row=new WrapPanel();body.Children.Add(row);
        foreach(var screen in Forms.Screen.AllScreens) screens.Items.Add(screen.DeviceName+(screen.Primary?"（メイン）":"")+$" {screen.Bounds.Width}×{screen.Bounds.Height}");
        screens.SelectedIndex=Math.Max(0,Array.FindIndex(Forms.Screen.AllScreens,s=>s.Bounds.Contains(current.X,current.Y)));
        screens.VerticalAlignment=VerticalAlignment.Center;row.Children.Add(screens);
        row.Children.Add(Button("選択画面全体に表示",()=>{
            var all=Forms.Screen.AllScreens;
            var b=all[Math.Clamp(screens.SelectedIndex,0,all.Length-1)].Bounds;
            ratio.IsChecked=false;limit.IsChecked=false;
            x.Text=b.X.ToString();y.Text=b.Y.ToString();width.Text=b.Width.ToString();height.Text=b.Height.ToString();
            Apply();
        }));
        row.Children.Add(limit);
        var controls=new WrapPanel();body.Children.Add(controls);
        controls.Children.Add(test);controls.Children.Add(Button("配置を適用・保存",()=>Apply()));controls.Children.Add(toggle);
        controls.Children.Add(Button("表示を再接続",()=>overlay?.Reload()));
        body.Children.Add(new TextBlock{Text="水色の実線  スタンプ  ／  黄緑の破線  キャラクター　　手元だけのテストです。スタンプ許可がOFFでも見本を表示します。",TextWrapping=TextWrapping.Wrap,Foreground=Brushes.DarkSlateGray});
        var details=new StackPanel();
        body.Children.Add(new Expander{Header="手元表示の位置・サイズ・不透明度・カーソル回避",Content=details,Margin=new Thickness(0,8,0,4)});
        var grid=new UniformGrid{Columns=4};details.Children.Add(grid);
        AddLabel(grid,"左位置（px）",x);AddLabel(grid,"上位置（px）",y);AddLabel(grid,"幅（px）",width);AddLabel(grid,"高さ（px）",height);
        details.Children.Add(ratio);AddLabel(details,"不透明度（20〜100%）",opacity);details.Children.Add(exclude);
        details.Children.Add(avoid);AddLabel(details,"カーソル回避範囲（30〜300px）",radius);
        details.Children.Add(new TextBlock{Text="タスクバーは自動回避します。テスト中の数値変更は手元でプレビューし、「配置を適用・保存」で確定します。",TextWrapping=TextWrapping.Wrap});
        test.Click+=(_,_)=>{
            if(overlay?.Testing==true){EndTest();return;}
            if(overlay==null){status.Text="手元表示をONにしてください。初回は「配信・参加管理」で「まとめて準備」を押します。";return;}
            if(!overlay.PageReady){status.Text="表示の接続を待っています。接続後にもう一度押してください。";return;}
            test.Content="表示テスト終了";overlay.SetTesting(true);PreviewPlacement();

        };
        foreach(var box in new[]{x,y,width,height,opacity,radius})box.TextChanged+=(_,_)=>PreviewPlacement();
        foreach(var check in new[]{exclude,avoid,ratio,limit})check.Click+=(_,_)=>PreviewPlacement();
        toggle.Click += async (_, _) => { if (overlay == null) { if (!Apply()) return; await Open(); } else StopOverlay(); };
        status.Margin = new Thickness(0, 4, 0, 12); body.Children.Add(status);
        InputFrom(current); status.Text = warning ?? "「配信・参加管理」で「まとめて準備」を押すと表示テストができます。";
        timer.Tick += async (_, _) => await Probe(); timer.Start(); Loaded += async (_, _) => await Probe();
        Closing += async (_, e) => { if(shutdownComplete)return;e.Cancel=true;if(closing)return;closing = true;guide?.Close();timer.Stop();StopOverlay();http.Dispose();await participation.ShutdownAsync();shutdownComplete=true;_ = Dispatcher.BeginInvoke(new Action(Close)); };
    }
    static void AddLabel(Panel target, string label, FrameworkElement control)
    { var p = new StackPanel { Margin = new Thickness(3, 6, 7, 2) }; p.Children.Add(new TextBlock { Text = label }); control.Margin = new Thickness(0, 4, 0, 2); if (control is TextBox box) box.Padding = new Thickness(6); p.Children.Add(control); target.Children.Add(p); }
    static Button Button(string text, Action action) { var b = new Button { Content = text, Margin = new Thickness(3), Padding = new Thickness(10, 6, 10, 6) }; b.Click += (_, _) => action(); return b; }
    void InputFrom(Placement p) { x.Text = p.X.ToString(); y.Text = p.Y.ToString(); width.Text = p.Width.ToString(); height.Text = p.Height.ToString(); opacity.Text = Math.Round(p.Opacity * 100).ToString(); exclude.IsChecked = p.ExcludeCapture; avoid.IsChecked = p.AvoidCursor; radius.Text = p.CursorRadius.ToString(); limit.IsChecked=p.StampInScene; }
    Placement ReadPlacement()
    {
            int w = int.Parse(width.Text), h = int.Parse(height.Text);
            if (ratio.IsChecked == true && w != current.Width) h = (int)Math.Round(w * sceneRatio);
            var next = new Placement(int.Parse(x.Text), int.Parse(y.Text), w, h, double.Parse(opacity.Text) / 100, exclude.IsChecked == true, avoid.IsChecked == true, int.Parse(radius.Text),limit.IsChecked==true); next.Validate();
            if (!Forms.Screen.AllScreens.Any(s => s.Bounds.IntersectsWith(new System.Drawing.Rectangle(next.X, next.Y, next.Width, next.Height)))) throw new ArgumentException("表示位置がすべての画面の外です。ディスプレイを選び直してください。");
            return next;
    }
    void PreviewPlacement()
    {
        if(overlay?.Testing!=true)return;
        try{overlay.Place(ReadPlacement());status.Text="表示テスト中 · 参加者やOBSには送信しません。終了するまで繰り返します。";}
        catch(Exception ex) when(ex is FormatException or OverflowException or ArgumentException){status.Text="配置の数値を確認してください。";}
    }
    void EndTest()
    {
        test.Content="表示テスト開始";
        if(overlay?.Testing!=true)return;
        overlay.SetTesting(false);InputFrom(current);overlay.Place(current);status.Text="通常の手元表示に戻りました。";
    }
    bool Apply()
    {
        try
        {
            var next=ReadPlacement();
            var file = Path.Combine(data, "settings.json"); File.WriteAllText(file + ".tmp", JsonSerializer.Serialize(next)); File.Move(file + ".tmp", file, true);
            current = next; InputFrom(current); overlay?.Place(current); status.Text = "配置を適用・保存しました。"; return true;
        }
        catch (Exception e) { status.Text = e is ArgumentException ? e.Message : "設定を保存できません。数値や保存先を確認してください。"; return false; }
    }
    async Task Open()
    {
        toggle.IsEnabled = false;
        try
        {
            var candidate = new Overlay(data, s => { if (!closing) status.Text = s; }); overlay = candidate;
            candidate.Show(); candidate.Place(current); toggle.Content = "手元表示をOFF";
            await candidate.Initialize();
        }
        catch { StopOverlay(); status.Text = "透明表示を初期化できませんでした。WebView2 Runtimeと試作サーバーの起動を確認してください。"; }
        finally { if (!closing) toggle.IsEnabled = true; }
    }
    void StopOverlay() { EndTest(); var old = overlay; overlay = null; old?.Close(); toggle.Content = "手元表示をON"; if (!closing) status.Text = "手元表示はOFFです。OBSと参加受付は変更していません。"; }
    async Task Probe()
    {
        if (probing || closing) return; probing = true;
        try
        {
            using var response = await http.GetAsync("http://127.0.0.1:17873/state"); response.EnsureSuccessStatusCode();
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            bool responding = response.Headers.TryGetValues("X-Obs-View",out var values) && values.Contains("connected");
            obsStatus.Text = responding ? "OBS 表示　接続中" : "OBS 表示　応答待ち（シーン・ソースを確認）";
            obsStatus.Foreground = responding ? Brushes.DarkGreen : Brushes.SaddleBrown;
            var scene = doc.RootElement.GetProperty("scene"); sceneRatio = scene.GetProperty("height").GetDouble() / scene.GetProperty("width").GetDouble();
            if (overlay != null) { if (!overlay.PageReady) overlay.Reload(); if(!overlay.Testing)status.Text = doc.RootElement.GetProperty("enabled").GetBoolean() ? "共通表示へ接続中。透明表示はクリック透過・非アクティブです。" : "サーバーは起動中ですが参加受付はOFFです。"; }
            if (diagnostics && overlay != null) File.WriteAllText(Path.Combine(data, "diagnostics.json"), JsonSerializer.Serialize(overlay.Diagnostics()));
        }
        catch { obsStatus.Text = "OBS 表示　準備前・サーバー未接続"; obsStatus.Foreground = Brushes.DimGray; if (overlay != null) { overlay.Blank(); status.Text = "キャラ試作サーバーへ接続できません。再接続まで透明表示を空にしています。"; } }
        finally { probing = false; }
    }
}

sealed class Overlay : Window
{
    readonly WebView2CompositionControl view = new() { Focusable = false, IsTabStop = false, IsHitTestVisible = false, DefaultBackgroundColor = System.Drawing.Color.Transparent };
    readonly string data; readonly Action<string> report; IntPtr handle; bool initialized, disposed; public bool Testing { get; private set; }
    readonly DispatcherTimer cursorTimer = new() { Interval = TimeSpan.FromMilliseconds(50) };
    Placement placement = new(); bool cursorBusy;
    public bool PageReady { get; private set; }
    public Overlay(string folder, Action<string> status)
    {
        data = folder; report = status; Title = "ResComGet 透明キャラ表示"; WindowStyle = WindowStyle.None; AllowsTransparency = true; Background = Brushes.Transparent;
        Topmost = true; ShowInTaskbar = false; ShowActivated = false; Focusable = false; IsHitTestVisible = false; ResizeMode = ResizeMode.NoResize;
        Width = 1000; Height = 240; Content = view; view.Visibility = Visibility.Hidden;
        SourceInitialized += (_, _) => { handle = new WindowInteropHelper(this).Handle; Native.SetWindowLongPtr(handle, -20, new IntPtr(Native.GetWindowLongPtr(handle, -20).ToInt64() | 0x08000000 | 0x80 | 0x20)); HwndSource.FromHwnd(handle).AddHook(Hook); };
        cursorTimer.Tick += async (_, _) => await SendCursor(); cursorTimer.Start();
        Closed += (_, _) => { disposed = true; cursorTimer.Stop();  try { view.Dispose(); } catch { report("表示リソースの解放を確認できませんでした。操作画面を閉じて再起動してください。"); } };
    }
    IntPtr Hook(IntPtr hwnd, int msg, IntPtr w, IntPtr l, ref bool handled)
    {
        if (msg == 0x21) { handled = true; return new IntPtr(3); }
        if (msg == 0x84) { handled = true; return new IntPtr(-1); }
        // WM_SETTINGCHANGE / WM_DISPLAYCHANGE. Let Windows finish updating the work area.
        if (msg is 0x1A or 0x7E && !repositionPending)
        {
            repositionPending = true;
            Dispatcher.InvokeAsync(() => {
                repositionPending = false;
                if (!disposed) PositionOverlay();
            }, DispatcherPriority.Background);
        }
        return IntPtr.Zero;
    }
    bool repositionPending;
    void PositionOverlay()
    {
        var r = TaskbarLayout.Resolve(placement);
        Native.SetWindowPos(handle, new IntPtr(-1), r.X, r.Y, r.Width, r.Height, 0x10);
    }
    public void Place(Placement p)
    {
        var changed=placement.StampInScene!=p.StampInScene;
        placement = p;
        if(changed)SyncPreview();
        Opacity = p.Opacity;
        if (handle == IntPtr.Zero) return;
        PositionOverlay();
        if (!Native.SetWindowDisplayAffinity(handle, p.ExcludeCapture ? 0x11u : 0u)) report("配置済み。画面キャプチャ除外はこの環境で設定できませんでした。");
    }
    async Task SendCursor()
    {
        if (disposed || !PageReady || cursorBusy || handle == IntPtr.Zero) return;
        cursorBusy = true;
        try
        {
            var info = new Native.CursorInfo { Size = Marshal.SizeOf<Native.CursorInfo>() };
            bool visible = Native.GetCursorInfo(ref info) && (info.Flags & 1) != 0;
            if (!Native.GetClientRect(handle, out var rect)) return;
            var point = info.Position;
            visible = visible && Native.ScreenToClient(handle, ref point);
            var payload = JsonSerializer.Serialize(new { enabled = placement.AvoidCursor, visible, x = point.X, y = point.Y, width = rect.Right, height = rect.Bottom, radius = placement.CursorRadius });
            await view.CoreWebView2.ExecuteScriptAsync("window.listenerDesktopCursor?.update(" + payload + ");");
        }
        catch { /* Navigation and closing can interrupt an in-flight update. */ }
        finally { cursorBusy = false; }
    }
    static bool Local(string uri) => Uri.TryCreate(uri, UriKind.Absolute, out var u) && u.Scheme == "http" && u.Host == "127.0.0.1" && u.Port == 17873;
    public async Task Initialize()
    {
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "webview-profile"));
        if (disposed) return; await view.EnsureCoreWebView2Async(env); if (disposed) return;
        var core = view.CoreWebView2; core.Settings.AreDefaultContextMenusEnabled = false; core.Settings.AreDevToolsEnabled = false; core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsStatusBarEnabled = false; core.Settings.AreDefaultScriptDialogsEnabled = false; core.Settings.IsZoomControlEnabled = false;
        core.NewWindowRequested += (_, e) => e.Handled = true; core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, e) => e.Cancel = true;
        core.NavigationStarting += (_, e) => { if (e.Uri != "http://127.0.0.1:17873/") e.Cancel = true; };
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => { if (!Local(e.Request.Uri)) e.Response = env.CreateWebResourceResponse(new MemoryStream(), 403, "Blocked", "Content-Type: text/plain"); };
        core.NavigationCompleted += (_, e) => {
            PageReady=e.IsSuccess;view.Visibility=PageReady?Visibility.Visible:Visibility.Hidden;
            if(PageReady)SyncPreview();
            report(PageReady?(Testing?"表示テスト中":"手元表示を開始しました。"):"サーバーの起動を待っています。");
        };
        core.ProcessFailed += (_, _) => { Blank(); report("表示プロセスが停止しました。手元表示をOFF→ONで再起動してください。"); };
        initialized = true; Reload();
    }
    public void Reload() { if (initialized && !disposed) { PageReady = false; view.CoreWebView2.Navigate("http://127.0.0.1:17873/"); } }
    public void SetTesting(bool enabled){Testing=enabled;SyncPreview();}
    async void SyncPreview()
    {
        if(disposed||!PageReady)return;
        try{
            var args=JsonSerializer.Serialize(new[]{Testing,placement.StampInScene});
            await view.CoreWebView2.ExecuteScriptAsync("window.listenerDesktopPreview?.(..."+args+")");
        }catch(Exception){if(!disposed)report("手元表示の更新に失敗しました。再接続してください。");}
    }
    public void Blank() { PageReady = false; view.Visibility = Visibility.Hidden; }
    public object Diagnostics() { Native.GetWindowRect(handle, out var r); return new { PageReady, Styles = Native.GetWindowLongPtr(handle, -20).ToInt64(), ForegroundIsOverlay = Native.GetForegroundWindow() == handle, r.Left, r.Top, r.Right, r.Bottom, Width = ActualWidth, Height = ActualHeight }; }
}

static class Native
{
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct CursorInfo { public int Size; public uint Flags; public IntPtr Cursor; public Point Position; }
    [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CursorInfo info);
    [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr h, ref Point p);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out Rect r);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] public static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int z, uint flags);
    [DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(IntPtr h, uint affinity);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
