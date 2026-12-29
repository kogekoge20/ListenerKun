using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace ListenerDesktop;

sealed class ParticipationControl : Grid
{
    readonly string adminUrl;
    readonly string root,data;
    readonly Func<Task> showOverlay;readonly Action hideOverlay;
    readonly TextBlock status=new(){Text="「まとめて準備」でサーバー・公開接続・手元表示を準備します。参加受付はその後にONにします。",TextWrapping=TextWrapping.Wrap,Margin=new Thickness(6,8,6,10)};
    readonly Button prepare=new(){Content="まとめて準備",Padding=new Thickness(14,8,14,8),Margin=new Thickness(4)};
    enum Phase { Idle, Starting, Running, Stopping }
    Phase phase;
    Task? stopping;
    void SetPhase(Phase next)
    {
        phase=next;
        prepare.Content=next switch {
            Phase.Starting=>"準備中…", Phase.Running=>"まとめて停止", Phase.Stopping=>"停止中…", _=>"まとめて準備"
        };
        prepare.IsEnabled=!closing && next is Phase.Idle or Phase.Running;
        prepare.Background=next==Phase.Running ? Brushes.Maroon : new SolidColorBrush(Color.FromRgb(37,102,84));
        if(next!=Phase.Running)publicReady=false;
        UpdateConnection();
        PhaseChanged?.Invoke();
    }
    readonly Grid top=new(){Margin=new Thickness(10)};
    FrameworkElement? displayControls;
    int selectedTab;
    internal event Action? GuideRequested;
    internal event Action? ConnectionRequested, PhaseChanged;
    readonly TextBlock connection = new(){VerticalAlignment=VerticalAlignment.Center,Margin=new Thickness(8,0,0,0),Foreground=Brushes.DarkGreen};
    readonly Button copyListener;
    readonly Action<string> writeClipboard;
    readonly Func<string> readClipboard;
    ListenerShareWindow? share;
    ConnectionMode mode;
    bool publicReady;
    internal void SelectMode(ConnectionMode selected)
    {
        if(!CanConfigure)return;
        mode=selected;
        publicReady=false;
        UpdateConnection();
        status.Text=mode switch {
            ConnectionMode.Local=>"「まとめて準備」でこのPCだけで試せます。外部のリスナーを招待する場合は「接続設定」を開いてください。",
            ConnectionMode.Quick=>"「まとめて準備」で参加ページを外部に公開し、一時URLを発行します。参加受付はOFFから始まります。",
            _=>"「まとめて準備」で登録済みの固定URLへの接続を開始します。参加受付はOFFから始まります。"
        };
        if(placeholder.Visibility==Visibility.Visible)ShowSavedSettings();
    }
    void UpdateConnection()
    {
        if(!publicReady)share?.Close();
        var label=mode switch {ConnectionMode.Local=>"ローカル動作確認",ConnectionMode.Quick=>"かんたん接続",_=>"固定URL"};
        connection.Text=label+(mode==ConnectionMode.Local?"":publicReady?"　公開中":phase==Phase.Starting?"　準備中":"　未接続");
        copyListener.IsEnabled=mode==ConnectionMode.Fixed || (mode==ConnectionMode.Quick && phase==Phase.Running && publicReady);
        copyListener.ToolTip=mode==ConnectionMode.Local?"外部から招待するには「接続設定」で接続方法を変更します。":
            "リスナーURLをコピーして、スマホで確認できるQRコードを表示します。";
    }
    internal bool CanConfigure => !closing && phase==Phase.Idle;
    internal void AttachControls(FrameworkElement controls)
    {
        displayControls=controls;controls.Visibility=Visibility.Collapsed;Children.Add(controls);
    }
    internal void ShowTab(int tab)
    {
        if(tab==3&&CanConfigure)share?.Close();
        selectedTab=tab;
        top.Visibility=tab==0?Visibility.Visible:Visibility.Collapsed;
        if(displayControls!=null)displayControls.Visibility=tab==1?Visibility.Visible:Visibility.Collapsed;
        if(adminPageReady)UpdatePage();
        else if(placeholder.Visibility==Visibility.Visible)ShowSavedSettings();
    }
    async void UpdatePage()
    {
        try{await web.CoreWebView2.ExecuteScriptAsync($"window.showControlTab?.({selectedTab})");}
        catch(InvalidOperationException){if(!closing)status.Text="管理画面に再接続してください。";}
    }
    readonly TextBlock rosterTitle=new(){Text="いまの参加者",FontWeight=FontWeights.SemiBold,FontSize=15,Margin=new Thickness(0,0,0,5)};
    const string RosterHint="「まとめて準備」の後に確認できます。";
    readonly TextBlock roster=new(){Text=RosterHint,TextWrapping=TextWrapping.Wrap,LineHeight=23};
    readonly WebView2CompositionControl web=new();
    readonly ScrollViewer placeholder=new(){VerticalScrollBarVisibility=ScrollBarVisibility.Auto};
    void ShowSavedSettings()
    {
        adminPageReady=false;
        web.Visibility=Visibility.Hidden;
        placeholder.Visibility=Visibility.Visible;
        if(selectedTab==3)return;
        var body=new StackPanel{Margin=new Thickness(18,8,18,14),MaxWidth=940};
        placeholder.Content=body;
        placeholder.ScrollToTop();
        var green=new SolidColorBrush(Color.FromRgb(32,105,85));
        var ink=new SolidColorBrush(Color.FromRgb(28,57,48));
        void Block(string title,string text,string? hint=null)
        {
            var panel=new StackPanel();
            panel.Children.Add(new TextBlock{Text=title,Foreground=green,FontSize=16,FontWeight=FontWeights.SemiBold,TextWrapping=TextWrapping.Wrap});
            panel.Children.Add(new TextBlock{Text=text,Foreground=ink,LineHeight=23,Margin=new Thickness(0,5,0,0),TextWrapping=TextWrapping.Wrap});
            if(hint!=null)panel.Children.Add(new TextBlock{Text=hint,Foreground=Brushes.DimGray,FontSize=13,LineHeight=21,Margin=new Thickness(0,6,0,0),TextWrapping=TextWrapping.Wrap});
            body.Children.Add(new Border{Child=panel,Background=Brushes.White,
                Padding=new Thickness(16,12,16,12),Margin=new Thickness(0,0,0,10),CornerRadius=new CornerRadius(9)});
        }
        // Read only display values. Never open a gateway or rewrite settings just to preview them.
        void Summary(string title,string file,string hint,Func<JsonElement,string> describe)
        {
            var path=Path.Combine(Path.GetDirectoryName(data)!,"listener-gateway",file);
            try
            {
                if(!File.Exists(path)){Block(title+"  ·  初期値",describe(default),hint);return;}
                using var input=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
                if(input.Length>1048576)throw new InvalidDataException();
                using var doc=JsonDocument.Parse(input);
                var value=doc.RootElement;
                if(file!="emoji.json"&&value.GetProperty("version").GetInt32()!=1)throw new InvalidDataException();
                Block(title+"  ·  保存済み",describe(value),hint);
            }
            catch(Exception ex) when(ex is IOException or UnauthorizedAccessException or JsonException or InvalidDataException or InvalidOperationException or KeyNotFoundException or FormatException)
            {Block(title,"保存内容を読み取れません。設定ファイルは変更していません。",hint);}
        }
        static string On(bool enabled)=>enabled?"ON":"OFF";
        if(selectedTab==0)
        {
            Summary("参加受付","emoji.json","「まとめて準備」の後に、参加のON／OFFと絵文字ぽんの許可を変更できます。",
                v=>"絵文字ぽん　"+On(v.ValueKind!=JsonValueKind.Undefined&&v.GetProperty("effects").GetBoolean()));
            Block("公開接続の管理",mode switch {
                ConnectionMode.Local=>"外部には公開しません。参加のテストには「受付パネルを開く」を使います。",
                ConnectionMode.Quick=>"一時URLを知る人は誰でもページを開けます。参加OFFは一時停止、公開終了は「まとめて停止」です。",
                _=>File.Exists(Path.Combine(Path.GetDirectoryName(data)!,"listener-gateway","fixed-public.json"))
                    ?"登録済みの参加ページを使います。":"「接続設定」で先に固定URLを登録してください。"
            },"接続方法は「接続設定」で変更できます。");
            return;
        }
        body.Children.Add(new TextBlock{Text="「配信・参加管理」で「まとめて準備」を押すと、以下の項目を操作できます。固定URLへの接続や参加ONは不要です。",
            Foreground=green,TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,0,0,10)});
        if(selectedTab==1)
            Summary("キャラクターの表示設定・OBSプレビュー","scene.json","設定の変更とプレビューは「まとめて準備」の後に利用できます。",v=>{
                if(v.ValueKind==JsonValueKind.Undefined)return "表示範囲　1000 × 240 px　　人型サイズ　64 px　　動物デザイン　イラスト調";
                var s=v.GetProperty("scene");
                var style=s.TryGetProperty("animalStyle",out var a)&&a.GetString()=="classic"?"プロトタイプ":"イラスト調";
                return $"表示範囲　{s.GetProperty("width").GetInt32()} × {s.GetProperty("height").GetInt32()} px　　人型サイズ　{s.GetProperty("size").GetInt32()} px　　動物デザイン　{style}";
            });
        Summary(selectedTab==1?"スタンプの表示・音・受付設定":"使用可能なスタンプ","stamps/catalog.json",
            selectedTab==1?"顔の有無や音量などは「まとめて準備」の後に変更できます。"
                :"「まとめて準備」の後に個別編集ができます。顔の変更は「表示設定」→「スタンプの表示・音・受付設定」から行えます。",v=>{
            bool fresh=v.ValueKind==JsonValueKind.Undefined;
            var s=fresh?default:v.GetProperty("settings");
            bool Flag(string name,bool fallback)=>fresh||!s.TryGetProperty(name,out var field)?fallback:field.GetBoolean();
            int Number(string name,int fallback)=>fresh||!s.TryGetProperty(name,out var field)?fallback:field.GetInt32();
            string face=Flag("faceless",true)?"顔なし":"顔付き";
            string line=$"標準スタンプ　{face}　　アニメーション　{On(Flag("animation",true))}　　OBSの音　{On(Flag("sound",false))}";
            line+=$"\n表示サイズ　{Number("size",110)} px　　表示時間　{Number("duration",4000)/1000d:0.###} 秒　　音量　{Number("volume",30)}%";
            if(selectedTab==2){
                var approved=fresh?Array.Empty<string>():v.GetProperty("records").EnumerateArray()
                    .Where(r=>r.GetProperty("status").GetString()=="approved").Select(r=>r.GetProperty("name").GetString()).ToArray();
                line+=$"\nスタンプ受付　{On(Flag("enabled",true))}　　素材申請　{On(Flag("submissions",true))}";
                line+="\n標準 4 種　拍手・おこ・うれしー・びっくり";
                line+=$"\n追加 {approved.Length} 件"+(approved.Length>0?"　"+string.Join("、",approved):"");
            }
            return line;
        });
        if(selectedTab==1)Block("詳細設定 · OBS負荷試験（共通表示に反映）","「まとめて準備」の後に実行できます。");
        else{
            Block("承認待ち","申請の確認と承認は「まとめて準備」の後に行えます。");
            Block("非公開のスタンプ","「まとめて準備」の後に一覧を確認できます。");
        }
    }
    Process? process;OwnedServiceJob? job;TaskCompletionSource<bool>? preparing;Task? localViewPreparation;bool initialized,initializing,closing,adminPageReady;
    public ParticipationControl(string root,string data,Func<Task> showOverlay,Action hideOverlay,string adminUrl="http://127.0.0.1:17871/",Action<string>? writeClipboard=null,Func<string>? readClipboard=null)
    {
        if(!Uri.TryCreate(adminUrl,UriKind.Absolute,out var adminUri)||adminUri.Scheme!="http"||adminUri.Host!="127.0.0.1")throw new ArgumentException("Local admin URL required.");
        this.adminUrl=adminUrl;this.root=root;this.data=data;this.showOverlay=showOverlay;this.hideOverlay=hideOverlay;
        this.writeClipboard=writeClipboard??(text=>System.Windows.Forms.Clipboard.SetDataObject(
            new System.Windows.Forms.DataObject(DataFormats.UnicodeText,text),true,retryTimes:3,retryDelay:25));
        this.readClipboard=readClipboard??Clipboard.GetText;
        RowDefinitions.Add(new RowDefinition{Height=GridLength.Auto});RowDefinitions.Add(new RowDefinition{Height=new GridLength(1,GridUnitType.Star)});
        prepare.Background=new SolidColorBrush(Color.FromRgb(37,102,84));prepare.Foreground=Brushes.White;

        top.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(2,GridUnitType.Star)});
        top.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star),MinWidth=190});
        Children.Add(top);
        var header=new StackPanel();top.Children.Add(header);
        var list=new DockPanel();
        DockPanel.SetDock(rosterTitle,Dock.Top);list.Children.Add(rosterTitle);
        list.Children.Add(new ScrollViewer{Content=roster,VerticalScrollBarVisibility=ScrollBarVisibility.Auto,Height=110});
        var card=new Border{Background=new SolidColorBrush(Color.FromRgb(233,242,237)),CornerRadius=new CornerRadius(10),Padding=new Thickness(12),Margin=new Thickness(8,4,4,4),Child=list};
        SetColumn(card,1);top.Children.Add(card);
        header.Children.Add(new TextBlock{Text="リスナー君・配信コントロール",FontSize=22,FontWeight=FontWeights.SemiBold,Margin=new Thickness(6)});
        var buttons=new WrapPanel();buttons.Children.Add(prepare);
        buttons.Children.Add(MakeButton("使い方",()=>GuideRequested?.Invoke()));
        buttons.Children.Add(MakeButton("接続設定",()=>ConnectionRequested?.Invoke()));
        buttons.Children.Add(connection);header.Children.Add(buttons);
        copyListener=MakeButton("リスナーURLをコピー",async()=>await CopyListener());
        ToolTipService.SetShowOnDisabled(copyListener,true);
        var urls=new WrapPanel();urls.Children.Add(MakeButton("管理URLをコピー",()=>Copy(this.adminUrl)));urls.Children.Add(copyListener);
        urls.Children.Add(MakeButton("受付パネルを開く",()=>OpenLocal("http://127.0.0.1:17872/")));
        urls.Children.Add(MakeButton("見た目のプレビュー",()=>OpenLocal(this.adminUrl+"appearance-preview")));
        header.Children.Add(urls);header.Children.Add(status);
        Children.Add(placeholder);SetRow(placeholder,1);
        Children.Add(web);SetRow(web,1);web.Margin=new Thickness(8);web.Visibility=Visibility.Hidden;
        SelectMode(ConnectionMode.Local);
        prepare.Click+=async(_,e)=>{
            if(closing||!prepare.IsEnabled)return;
            if(phase==Phase.Idle)await Prepare();
            else if(phase==Phase.Running)await RequestStop();
        };
        Loaded+=async(_,_)=>{using var client=new HttpClient(new HttpClientHandler{UseProxy=false}){Timeout=TimeSpan.FromSeconds(2)};try{using var response=await client.GetAsync(this.adminUrl+"api/state");if(response.IsSuccessStatusCode)await LoadAdmin();}catch{}};
    }
    static Button MakeButton(string label,Action action){var b=new Button{Content=label,Margin=new Thickness(4),Background=Brushes.White,BorderBrush=new SolidColorBrush(Color.FromRgb(173,195,185)),Padding=new Thickness(10,5,10,5)};b.Click+=(_,_)=>action();return b;}
    bool Copy(string value)
    {
        static bool ClipboardBusy(Exception e)=>e is System.Runtime.InteropServices.ExternalException or InvalidOperationException;
        bool copied;
        try{writeClipboard(value);copied=true;}
        catch(Exception e) when(ClipboardBusy(e))
        {
            // Windows can report an error while flushing text that is already available for paste.
            try{copied=string.Equals(readClipboard(),value,StringComparison.Ordinal);}
            catch(Exception readError) when(ClipboardBusy(readError)){copied=false;}
        }
        status.Text=copied?"URLをコピーしました。":"コピーを確認できませんでした。もう一度押してください。";
        return copied;
    }
    void ShowInvitation(string url)
    {
        var copied=Copy(url);
        if(share!=null&&share.Address!=url)share.Close();
        if(share==null){
            share=new ListenerShareWindow(url,mode,CopyListener){Owner=Window.GetWindow(this)};
            share.Closed+=(_,_)=>share=null;
        }
        share.ShowResult(copied,publicReady);
        if(!share.IsVisible)share.Show();
        else share.Activate();
    }
    void OpenLocal(string url)
    {
        if(!adminPageReady){status.Text="先に「まとめて準備」を押してください。";return;}
        try{Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}
        catch{status.Text="ブラウザーを開けませんでした。";}
    }
    void UpdateRoster(object? sender,CoreWebView2WebMessageReceivedEventArgs e)
    {
        if(e.Source!=adminUrl||closing||web.Visibility!=Visibility.Visible)return;
        try{
            using var doc=JsonDocument.Parse(e.TryGetWebMessageAsString());
            var info=doc.RootElement;
            var lines=info.GetProperty("rows").EnumerateArray().Take(20).Select(r=>r.GetString());
            var value=string.Join(Environment.NewLine,lines);
            rosterTitle.Text="いまの参加者   "+info.GetProperty("count").GetString();
            roster.Text=value.Length==0?"参加者はいません":value;
        }catch(Exception ex) when(ex is JsonException or InvalidOperationException or KeyNotFoundException or ArgumentException){}
    }
    internal static string? ShareUrl(ConnectionMode mode,string? value)
    {
        if(!Uri.TryCreate(value,UriKind.Absolute,out var url)||url.Scheme!="https"||url.UserInfo!=""||
            !url.IsDefaultPort||url.PathAndQuery!="/"||url.Fragment!=""||url.AbsoluteUri.Length>152||
            url.Host.Split('.').Any(part=>part.Length is <1 or >63 || part.StartsWith('-') || part.EndsWith('-') ||
                part.Any(c=>!(c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-'))))return null;
        if(mode==ConnectionMode.Quick && url.Host.EndsWith(".trycloudflare.com",StringComparison.Ordinal) && url.Host.Split('.').Length==3 ||
           mode==ConnectionMode.Fixed && url.Host.EndsWith(".chatgpt.site",StringComparison.Ordinal) && url.Host.Split('.').Length==4)
            return url.AbsoluteUri;
        return null;
    }
    async Task CopyListener()
    {
        if(closing||mode==ConnectionMode.Local||phase==Phase.Stopping)return;
        if(mode==ConnectionMode.Quick){
            var current=process;
            if(phase!=Phase.Running||!publicReady)return;
            try{
                using var client=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(2)};
                using var state=JsonDocument.Parse(await client.GetStringAsync(adminUrl+"api/state"));
                if(closing||current!=process||!publicReady||phase!=Phase.Running)return;
                var url=ShareUrl(mode,state.RootElement.GetProperty("publicUrl").GetString());
                if(url!=null){ShowInvitation(url);return;}
                publicReady=false;UpdateConnection();
            }catch(Exception e) when(e is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException or KeyNotFoundException){}
            if(!closing&&current==process){share?.Close();status.Text="一時URLを確認できませんでした。公開接続の状態を確認してください。";}
            return;
        }
        try{
            using var config=JsonDocument.Parse(File.ReadAllText(Path.Combine(root,"data/listener-gateway/fixed-public.json")));
            var url=ShareUrl(mode,config.RootElement.GetProperty("site").GetString());
            if(url!=null){ShowInvitation(url);return;}
        }catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or KeyNotFoundException){}
        share?.Close();status.Text="「接続設定」で固定URLを登録してください。";
    }
    async Task LoadAdmin(bool force=false)
    {
        if(closing||initializing)return;initializing=true;
        try
        {
            if(initialized&&adminPageReady&&!force)return;
            if(!initialized)
            {
                var environment=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"webview-profile"));if(closing)return;await web.EnsureCoreWebView2Async(environment);if(closing)return;
                var core=web.CoreWebView2;core.Settings.AreDevToolsEnabled=false;core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.AreBrowserAcceleratorKeysEnabled=false;core.Settings.IsStatusBarEnabled=false;
                core.WebMessageReceived+=UpdateRoster;
                core.NewWindowRequested+=(_,e)=>e.Handled=true;core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;core.DownloadStarting+=(_,e)=>e.Cancel=true;
                core.NavigationCompleted+=(_,e)=>{
                    if(closing||web.Visibility!=Visibility.Visible)return;
                    adminPageReady=e.IsSuccess;
                    if(adminPageReady)UpdatePage();else ShowSavedSettings();
                };
                core.NavigationStarting+=(_,e)=>{if(!e.Uri.StartsWith(adminUrl,StringComparison.Ordinal))e.Cancel=true;};
                core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                core.WebResourceRequested+=(_,e)=>{if(!Uri.TryCreate(e.Request.Uri,UriKind.Absolute,out var url)||url.Scheme!="http"||url.Host!="127.0.0.1"||(url.Port!=new Uri(adminUrl).Port&&url.Port!=17873))e.Response=environment.CreateWebResourceResponse(new MemoryStream(),403,"Blocked","");};
                initialized=true;
            }
            placeholder.Visibility=Visibility.Collapsed;web.Visibility=Visibility.Visible;adminPageReady=false;web.CoreWebView2.Navigate(adminUrl);
        }
        catch{if(!closing)ShowSavedSettings();status.Text="管理画面を表示できません。WebView2 Runtimeとサーバーの起動を確認してください。";}
        finally{initializing=false;}
    }
    internal static ProcessStartInfo CreateServiceStartInfo(string root)
    {
        var start=new ProcessStartInfo(File.Exists(Path.Combine(AppContext.BaseDirectory,"node.exe")) ? Path.Combine(AppContext.BaseDirectory,"node.exe") : "node.exe"){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardInputEncoding=new UTF8Encoding(false),StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
        start.ArgumentList.Add(Path.Combine(root,"prototypes/listener-gateway/unified-service.cjs"));
        return start;
    }
    Task PrepareLocalView()=>localViewPreparation??=PrepareLocalViewCore();
    async Task PrepareLocalViewCore(){await LoadAdmin();if(!closing)await showOverlay();}
    internal void HandleLine(string? line)
    {
        if(line==null||line.Length>4096)return;
        try{using var json=JsonDocument.Parse(line);var message=json.RootElement.GetProperty("message").GetString();var type=json.RootElement.GetProperty("type").GetString();
            var sender=process;
            var published=json.RootElement.TryGetProperty("publicReady",out var ready)&&ready.ValueKind==JsonValueKind.True;
            if(!Dispatcher.HasShutdownStarted)Dispatcher.BeginInvoke(new Action(async()=>{
                if(closing||phase==Phase.Stopping||sender!=process)return;
                status.Text=(message??"").Replace("もう一度「まとめて準備」","「まとめて停止」の後、もう一度「まとめて準備」");
                if(type is "ready" or "error" or "disconnected"){
                    publicReady=published;
                    UpdateConnection();
                }
                if(type=="ready"){
                    preparing?.TrySetResult(true);
                    if(published && adminPageReady)try{await web.CoreWebView2.ExecuteScriptAsync("window.listenerGateway?.refresh()");}
                        catch(Exception e) when(e is InvalidOperationException or System.Runtime.InteropServices.COMException){}
                }
                if(type=="error"){
                    if(localViewPreparation!=null)status.Text+=" 再試行するには「まとめて停止」してから準備し直してください。";
                    preparing?.TrySetResult(false);
                }
                if(type=="server-ready")try{await PrepareLocalView();}catch{status.Text="ローカルサーバーは起動しました。手元表示を開けませんでした。「表示設定」で確認してください。";}
            }));
        }catch{}
    }
    async Task RequestStop()
    {
        prepare.IsEnabled=false;
        var current=process;
        bool? active=null;
        try
        {
            using var client=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(2)};
            using var json=JsonDocument.Parse(await client.GetStringAsync(adminUrl+"api/state"));
            active=json.RootElement.GetProperty("enabled").GetBoolean();
        }
        catch(Exception e) when(e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException){}
        if(closing||current!=process||phase!=Phase.Running)return;
        if(active!=false)
        {
            var message=active==true?"参加受付がONです。停止すると参加者がリセットされます。":"参加受付の状態を確認できませんでした。";
            var answer=MessageBox.Show(Window.GetWindow(this),message+"\n接続と手元表示をまとめて停止しますか？",
                "まとめて停止",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No);
            if(closing||current!=process||phase!=Phase.Running)return;
            if(answer!=MessageBoxResult.Yes){prepare.IsEnabled=true;return;}
        }
        hideOverlay();await StopAsync(true);
    }
    async Task Prepare()
    {
        if(closing||phase!=Phase.Idle)return;
        if(mode!=ConnectionMode.Local && !File.Exists(Path.Combine(root,"data/listener-gateway/tools/cloudflared.exe"))){
            status.Text="接続ツールが見つかりません。「接続設定」で cloudflared.exe の配置先と入手方法を確認してください。";
            return;
        }
        if(mode==ConnectionMode.Fixed&&!File.Exists(Path.Combine(root,"data/listener-gateway/fixed-public.json"))){
            status.Text="「接続設定」で固定URLを登録するか、別の接続方法を選んでください。";return;
        }
        SetPhase(Phase.Starting);stopping=null;localViewPreparation=null;status.Text="キャラ用サーバーを確認しています…";
        try
        {
            if(process==null||process.HasExited)
            {
                job?.Dispose();process?.Dispose();
                var start=CreateServiceStartInfo(root);
                process=Process.Start(start)??throw new IOException();
                try{job=new OwnedServiceJob(process);}catch{if(!process.HasExited)process.Kill();throw;}
                process.OutputDataReceived+=(sender,e)=>{if(sender==process)HandleLine(e.Data);};
                process.ErrorDataReceived+=(_,_)=>{};
                process.Exited+=(sender,_)=>Dispatcher.BeginInvoke(new Action(()=>{
                    if(closing||process!=sender||phase==Phase.Stopping)return;
                    preparing?.TrySetResult(false);
                    if(phase==Phase.Running){
                        hideOverlay();ShowSavedSettings();SetPhase(Phase.Idle);
                        status.Text="接続が終了しました。「まとめて準備」で再開できます。";
                    }
                }));
                process.EnableRaisingEvents=true;process.BeginOutputReadLine();process.BeginErrorReadLine();
            }
            preparing=new(TaskCreationOptions.RunContinuationsAsynchronously);
            await process.StandardInput.WriteLineAsync(JsonSerializer.Serialize(new{op="prepare",mode=mode.ToString().ToLowerInvariant()}));await process.StandardInput.FlushAsync();
            if(await preparing.Task.WaitAsync(TimeSpan.FromSeconds(75))&&!closing)await PrepareLocalView();
            else if(!closing&&localViewPreparation==null){
                await StopAsync();
                status.Text="準備できませんでした。ポートの使用状況を確認して再度お試しください。";
            }
        }
        catch{status.Text="準備できませんでした。Node.jsの有無や接続状況を確認してください。";}
        finally{
            preparing=null;
            if(!closing&&phase==Phase.Starting){
                SetPhase(process!=null&&!process.HasExited?Phase.Running:Phase.Idle);
                if(phase==Phase.Idle){hideOverlay();ShowSavedSettings();status.Text="準備できませんでした。接続状況を確認して再度お試しください。";}
            }
        }
    }
    public Task StopAsync(bool pauseReception=false)=>stopping??=StopCore(pauseReception);
    async Task StopCore(bool pauseReception)
    {
        if(!closing)ShowSavedSettings();
        rosterTitle.Text="いまの参加者";roster.Text=RosterHint;adminPageReady=false;
        SetPhase(Phase.Stopping);preparing?.TrySetResult(false);status.Text="この窓から起動した接続を終了しています…";
        var failed=false;
        try{if(process!=null&&!process.HasExited){await process.StandardInput.WriteLineAsync(pauseReception?"{\"op\":\"stop_all\"}":"{\"op\":\"stop\"}");await process.StandardInput.FlushAsync();try{await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(13));failed=process.ExitCode!=0;}catch{job?.Dispose();await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(3));failed=true;}}}
        catch{failed=true;job?.Dispose();}
        finally{job?.Dispose();job=null;process?.Dispose();process=null;if(!closing){status.Text=failed?"終了を一部確認できませんでした。管理画面で参加受付がOFFか確認してください。":"参加受付と手元表示を停止しました。別のcmdから起動済みだったサーバーは終了していません。";SetPhase(Phase.Idle);}}
    }
    public async Task ShutdownAsync(){closing=true;await StopAsync();try{web.Dispose();}catch{}}
}
