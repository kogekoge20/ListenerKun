using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;

namespace ListenerDesktop;

enum ConnectionMode { Local, Quick, Fixed }

static class ConnectionPreference
{
    static string FileName(string folder) => Path.Combine(folder,"connection-mode.txt");
    internal static ConnectionMode Read(string folder)
    {
        try {
            var path=FileName(folder);
            if(!File.Exists(path))
                return File.Exists(Path.Combine(Path.GetDirectoryName(folder)!,"listener-gateway","fixed-public.json"))
                    ?ConnectionMode.Fixed:ConnectionMode.Local;
            return File.ReadAllText(path).Trim() switch {
                "quick"=>ConnectionMode.Quick,"fixed"=>ConnectionMode.Fixed,_=>ConnectionMode.Local
            };
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException){return ConnectionMode.Local;}
    }
    internal static void Save(string folder, ConnectionMode mode)
    {
        Directory.CreateDirectory(folder);
        var path=FileName(folder);
        var tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            File.WriteAllText(tmp,mode.ToString().ToLowerInvariant());
            File.Move(tmp,path,true);
        } finally { File.Delete(tmp); }
    }
}

sealed class LocalGuide : Window
{
    // Separate from the old setup-seen marker: viewing a guide isn't opting out.
    static string Preference(string directory)=>Path.Combine(directory,"hide-local-guide");
    internal static bool Suppressed(string directory)=>File.Exists(Preference(directory));

    internal LocalGuide(string directory, Action openConnectionSettings)
    {
        Title="ローカル動作確認";
        WindowStartupLocation=WindowStartupLocation.Manual;
        ShowInTaskbar=false;
        ResizeMode=ResizeMode.CanResizeWithGrip;
        SizeToContent=SizeToContent.Height;
        Width=410;
        MinWidth=320;
        MinHeight=260;
        ContentRendered+=PlaceBesideOwner;
        FontFamily=new FontFamily("Yu Gothic UI");
        FontSize=14;
        Background=Brushes.White;
        var green=new SolidColorBrush(Color.FromRgb(32,105,85));
        Foreground=new SolidColorBrush(Color.FromRgb(28,57,48));
        var body=new StackPanel{Margin=new Thickness(20,16,20,20)};
        var scroll=new ScrollViewer{Content=body,VerticalScrollBarVisibility=ScrollBarVisibility.Auto};
        Content=scroll;
        var heading=new TextBlock{Text=Title,FontSize=23,FontWeight=FontWeights.SemiBold};
        body.Children.Add(heading);
        var notice=new TextBlock{TextWrapping=TextWrapping.Wrap,LineHeight=23,Foreground=green};
        body.Children.Add(new Border{
            Background=new SolidColorBrush(Color.FromRgb(234,245,238)),CornerRadius=new CornerRadius(8),
            Margin=new Thickness(0,14,0,6),Padding=new Thickness(14,10,14,10),
            Child=notice});
        var steps=new StackPanel();
        body.Children.Add(steps);
        void Step(int number,string text)
        {
            var row=new DockPanel{Margin=new Thickness(0,10,0,0)};
            row.Children.Add(new TextBlock{Text=number.ToString(),Width=26,FontWeight=FontWeights.Bold,Foreground=green,LineHeight=22});
            row.Children.Add(new TextBlock{Text=text,TextWrapping=TextWrapping.Wrap,LineHeight=22});
            steps.Children.Add(row);
        }
        var changePage=new Button{Margin=new Thickness(0,16,0,0),Padding=new Thickness(8,8,8,8),
            Background=Brushes.White,Foreground=green,BorderBrush=green,FontWeight=FontWeights.SemiBold};
        body.Children.Add(changePage);
        bool connecting=false;
        void ShowPage(bool connection)
        {
            connecting=connection;
            steps.Children.Clear();
            Title=heading.Text=connection?"公開URLの接続ガイド":"ローカル動作確認";
            if(connection)
            {
                notice.Text="配信ごとにURLを発行する「かんたん接続」はアカウント不要です。毎回同じURLを使う場合は「固定URL」を選びます。";
                Step(1,"「まとめて準備」を実行済みの場合は、「配信・参加管理」で「まとめて停止」を押します。");
                Step(2,"「接続設定」で接続方法を選び、案内に沿って cloudflared.exe を用意します。固定URLを選んだ場合は参加ページも登録します。");
                Step(3,"「接続ツールあり」を確認し、「配信・参加管理」で「まとめて準備」を押します。ここで外部にページが公開されます。");
                Step(4,"発行・接続後に「参加をONにする」→「リスナーURLをコピー」を押します。表示されたQRコードをスマホで読み取って確認できます。公開終了は「まとめて停止」です。");
                changePage.Content="ローカル動作確認に戻る";
            }
            else
            {
                notice.Text="このPCだけで試すときは、「接続設定」で「ローカル動作確認」を選びます。他の方法では「まとめて準備」で外部接続を開始します。";
                Step(1,"「配信・参加管理」で「まとめて準備」を押します。準備が終わると同じボタンが「まとめて停止」に変わります。");
                Step(2,"「表示設定」→「表示テスト開始」で位置を確認したら「表示テスト終了」を押します。");
                Step(3,"「配信・参加管理」に戻り、「参加をONにする」→「受付パネルを開く」→「参加する」の順に押します。");
                Step(4,"OBSでは「表示設定」→「キャラクターの表示設定・OBSプレビュー」にあるURLと幅・高さをブラウザソースに指定します。");
                changePage.Content="公開URLの接続ガイドへ進む";
            }
            scroll.ScrollToTop();
        }
        changePage.Click+=(_,_)=>{
            ShowPage(!connecting);
            if(connecting)openConnectionSettings();
        };
        ShowPage(false);
        body.Children.Add(new TextBlock{Text="この案内を開いたまま操作できます。閉じた後は「使い方」から開き直せます。",
            TextWrapping=TextWrapping.Wrap,FontSize=13,Foreground=Brushes.DimGray,Margin=new Thickness(0,18,0,0)});
        var footer=new DockPanel{Margin=new Thickness(0,16,0,0)};
        var hide=new CheckBox{Content="次から表示しない",IsChecked=Suppressed(directory),VerticalAlignment=VerticalAlignment.Center};
        var close=new Button{Content="閉じる",Background=green,Foreground=Brushes.White,BorderBrush=green,
            Padding=new Thickness(22,7,22,7),IsDefault=true};
        close.Click+=(_,_)=>Close();
        PreviewKeyDown+=(_,e)=>{if(e.Key==System.Windows.Input.Key.Escape){e.Handled=true;Close();}};
        DockPanel.SetDock(close,Dock.Right);
        footer.Children.Add(close);footer.Children.Add(hide);body.Children.Add(footer);
        Closing+=(_,_)=>{
            bool skip=hide.IsChecked==true;
            if(skip==Suppressed(directory))return;
            try{
                if(skip){
                    Directory.CreateDirectory(directory);
                    File.WriteAllText(Preference(directory),"1");
                }else File.Delete(Preference(directory));
            }catch(Exception ex) when(ex is IOException or UnauthorizedAccessException){
                MessageBox.Show(this,"案内の表示設定を保存できませんでした。保存先の書き込み権限を確認してください。",Title);
            }
        };
    }

    void PlaceBesideOwner(object? sender,EventArgs e)
    {
        ContentRendered-=PlaceBesideOwner;
        if(Owner==null)return;
        var owner=new WindowInteropHelper(Owner).Handle;
        var handle=new WindowInteropHelper(this).Handle;
        if(!Native.GetWindowRect(owner,out var main)||!Native.GetWindowRect(handle,out var box))return;
        // Screen and HWND coordinates are both physical pixels, including on secondary monitors.
        var work=System.Windows.Forms.Screen.FromHandle(owner).WorkingArea;
        int gap=8, spaceRight=work.Right-main.Right-gap, spaceLeft=main.Left-work.Left-gap;
        int width=box.Right-box.Left, height=Math.Min(box.Bottom-box.Top,work.Height);
        int min=(int)Math.Ceiling(MinWidth*VisualTreeHelper.GetDpi(this).DpiScaleX);
        int available=Math.Max(spaceRight,spaceLeft);
        if(available>=min)width=Math.Min(width,available);
        int x=spaceRight>=width?main.Right+gap:spaceLeft>=width?main.Left-gap-width:work.Right-width;
        int y=Math.Clamp(main.Top,work.Top,work.Bottom-height);
        Native.SetWindowPos(handle,IntPtr.Zero,Math.Max(work.Left,x),y,width,height,0x0014);
    }
}

sealed class SetupPage : ScrollViewer
{
    static readonly Brush Ink = new SolidColorBrush(Color.FromRgb(28, 57, 48));
    static readonly Brush Green = new SolidColorBrush(Color.FromRgb(32, 105, 85));
    static readonly Brush Muted = new SolidColorBrush(Color.FromRgb(77, 99, 92));
    static readonly Brush Line = new SolidColorBrush(Color.FromRgb(211, 226, 217));
    readonly string directory, gateway, config;
    readonly RadioButton[] choices;
    readonly TextBlock modeHint=Paragraph(""), toolState=Paragraph("");
    readonly FrameworkElement localCard, quickCard, fixedCard, toolCard;
    internal ConnectionMode Mode { get; private set; }
    internal event Action<ConnectionMode>? ModeChanged;
    readonly Func<bool> canConfigure;
    readonly TextBlock state = Paragraph(""), result = Paragraph("");
    readonly TextBox site = new() { MaxLength=200, Padding=new Thickness(9,6,9,6) };
    readonly PasswordBox key = new() { Padding=new Thickness(9,6,9,6) };
    readonly Expander registration = new();
    readonly CheckBox replace = new() { Content="保存済みの接続設定を置き換える", Margin=new Thickness(0,10,0,0) };
    readonly Button save = ActionButton("接続設定を保存");
    readonly Button create = ActionButton("新しい参加ページを準備する");
    readonly Button copy = ActionButton("サイト作成の依頼文をコピー");
    readonly StackPanel instructions = new() { Visibility=Visibility.Collapsed };
    readonly Label keyLabel = new() { Content="中継サイトの接続キー（BRIDGE_KEY）" };
    readonly TextBlock hint = Paragraph("");
    string? draft;
    string DraftPath => Path.Combine(gateway,"pending-site.key");
    internal SetupPage(string directory, Func<bool> canConfigure)
    {
        this.canConfigure=canConfigure;
        this.directory=directory;
        Mode=ConnectionPreference.Read(directory);
        gateway=Path.Combine(Path.GetDirectoryName(directory)!,"listener-gateway");
        config=Path.Combine(gateway,"fixed-public.json");
        VerticalScrollBarVisibility=ScrollBarVisibility.Auto;
        HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled;
        var body=new StackPanel { MaxWidth=840, Margin=new Thickness(24,22,24,30) };
        Content=body;
        body.Children.Add(Paragraph("リスナー君（仮）",14,Green,true));
        body.Children.Add(Paragraph("接続設定",26,Ink,true));
        body.Children.Add(Paragraph("「まとめて準備」で使う接続方法を選びます。選択は自動保存されます。"));
        var selector=Card(body,"接続方法");
        choices=new[]{"ローカル動作確認","かんたん接続（一時URL）","固定URL（ChatGPT Sites）"}
            .Select(label=>new RadioButton { Content=label,Foreground=Ink,GroupName="listener-mode",
                Margin=new Thickness(0,9,22,6),VerticalContentAlignment=VerticalAlignment.Center }).ToArray();
        var modes=new WrapPanel();
        foreach(var button in choices) {
            modes.Children.Add(button);
            button.Click+=(_,_)=>SelectMode((ConnectionMode)Array.IndexOf(choices,button));
        }
        selector.Children.Add(modes);
        selector.Children.Add(modeHint);

        var local=Card(body,"このPCだけで試す");
        localCard=ParentCard(local);
        local.Children.Add(Paragraph("外部には公開しません。アカウントや接続ツールなしで、操作・スタンプ・OBS表示を確認できます。"));
        local.Children.Add(Paragraph("「配信・参加管理」で「まとめて準備」を押し、「参加をONにする」→「受付パネルを開く」の順に進みます。"));

        var tools=Card(body,"接続ツールの準備");
        toolCard=ParentCard(tools);
        tools.Children.Add(toolState);
        tools.Children.Add(Paragraph("Windows 64-bit 版を公式サイトから取得し、名前を cloudflared.exe にして data\\listener-gateway\\tools に置きます。"));
        var actions=new WrapPanel();
        void Add(string label,Action action) {
            var b=ActionButton(label);
            b.Margin=new Thickness(0,10,8,0);
            b.Click+=(_,_)=>action();actions.Children.Add(b);
        }
        Add("公式ダウンロードを開く",()=>Open("https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/"));
        Add("配置先フォルダーを開く",()=>Open(Path.Combine(gateway,"tools"),true));
        Add("再確認",RefreshTool);
        tools.Children.Add(actions);

        var quick=Card(body,"一時URLで招待する");
        quickCard=ParentCard(quick);
        quick.Children.Add(Paragraph("ChatGPT・Cloudflare のアカウントは不要です。Cloudflare Quick Tunnels はテスト用で、接続の継続は保証されません。"));
        quick.Children.Add(Paragraph("1　「配信・参加管理」で「まとめて準備」を押します。この時点でURLを知る人がページを開けます。",14,Ink,true));
        quick.Children.Add(Paragraph("2　発行後、「参加をONにする」→「リスナーURLをコピー」を押すと、URLがコピーされ、スマホで確認できるQRコードが表示されます。"));
        quick.Children.Add(Paragraph("3　「参加をOFFにする」は一時停止です。「まとめて停止」で公開を終えます。次回はURLが変わります。"));
        var guide=ActionButton("かんたん接続ガイドを開く");
        guide.Click+=(_,_)=>Open(Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(gateway)!)!,"かんたん接続ガイド.txt"));
        quick.Children.Add(guide);

        var remote=Card(body,"リスナーを招待する  ·  ChatGPT Sites");
        fixedCard=ParentCard(remote);
        remote.Children.Add(Paragraph("配信者が固定URLを作るには、Sites で一般公開できるアカウントと専用の中継サイトが必要です。一般公開された参加ページを使うリスナーはログイン不要です。"));
        remote.Children.Add(state);
        remote.Children.Add(create);
        create.Click+=(_,_)=>PrepareSite();
        instructions.Children.Add(Paragraph("1　このPCで接続キーを用意しました。下のボタンで依頼文をコピーします。接続キーそのものはコピーされません。"));
        instructions.Children.Add(copy);
        copy.Click+=(_,_)=>{
            if(draft==null)return;
            try { Clipboard.SetText(RequestText(draft)); hint.Text="コピーしました。チャットには依頼文と Listener-Site.zip だけを送ってください。"; }
            catch(System.Runtime.InteropServices.ExternalException){hint.Text="コピーできませんでした。もう一度お試しください。";}
        };
        instructions.Children.Add(hint);
        instructions.Children.Add(Paragraph("2　Sites が使える新しいチャットに、起動ファイルと同じフォルダーの Listener-Site.zip を添付して依頼文を貼ります。既存サイトを選ばず、新規サイトの内容・公開範囲を確認してください。"));
        instructions.Children.Add(Paragraph("3　一般公開後、参加ページのURLを下に貼って保存します。会話の共有リンクは使えません。保存前に閉じた場合は、同じフォルダーで準備を再開できます。"));
        remote.Children.Add(instructions);
        registration.Margin=new Thickness(0,10,0,0);
        registration.Header="作成済みの参加ページを登録する";
        registration.Foreground=Ink;
        var form=new StackPanel { Margin=new Thickness(18,6,0,0) };
        registration.Content=form;
        form.Children.Add(new Label { Content="参加ページの固定URL（https://名前.ワークスペース.chatgpt.site）",Target=site });
        form.Children.Add(site);
        keyLabel.Target=key;
        form.Children.Add(keyLabel);
        form.Children.Add(key);
        form.Children.Add(Paragraph("ChatGPT のパスワードや API キーは使いません。接続キーはこのPCの data フォルダーに保存されます。共有しないでください。",13));
        form.Children.Add(replace);
        save.Click+=(_,_)=>Save();
        form.Children.Add(save);
        remote.Children.Add(registration);
        remote.Children.Add(result);
        remote.Children.Add(Paragraph("接続ツールの準備は README.md を参照してください。通常版と分けて試す手順は「別添・接続テスト.md」にあります。",13));
        remote.Children.Add(Paragraph("この画面ではサイトの新規作成や外部接続は行いません。登録後の接続は「まとめて準備」で開始します。",13));
        RefreshStatus();
    }

    static FrameworkElement ParentCard(StackPanel panel)=>(Border)panel.Parent;

    void Open(string path,bool folder=false)
    {
        try {
            if(folder)Directory.CreateDirectory(path);
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(path){UseShellExecute=true});
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception or InvalidOperationException){
            toolState.Foreground=Brushes.Firebrick;toolState.Text="開けませんでした。配布フォルダーの「かんたん接続ガイド.txt」または README.md を確認してください。";
        }
    }
    void RefreshTool()
    {
        bool ok=File.Exists(Path.Combine(gateway,"tools","cloudflared.exe"));
        toolState.Foreground=ok?Green:Brushes.SaddleBrown;
        toolState.Text=ok?"接続ツールあり（接続先は未検証）":"cloudflared.exe が見つかりません。配置したら「再確認」を押してください。";
    }
    void SelectMode(ConnectionMode next)
    {
        if(!canConfigure()||next==Mode){RefreshStatus();return;}
        try { ConnectionPreference.Save(directory,next); }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException){
            RefreshStatus();
            modeHint.Foreground=Brushes.Firebrick;
            modeHint.Text="接続方法を保存できませんでした。選択は変更していません。書き込み権限を確認してください。";
            return;
        }
        ClearSecret();
        Mode=next;
        RefreshStatus();
        ModeChanged?.Invoke(Mode);
    }

    static TextBlock Paragraph(string text,double size=14,Brush? color=null,bool bold=false) =>
        new() { Text=text,TextWrapping=TextWrapping.Wrap,FontSize=size,LineHeight=size*1.55,
            FontWeight=bold?FontWeights.SemiBold:FontWeights.Normal,Foreground=color??Muted,Margin=new Thickness(0,3,0,0) };
    static Button ActionButton(string text) =>
        new() { Content=text,HorizontalAlignment=HorizontalAlignment.Left,Padding=new Thickness(18,8,18,8),
            Margin=new Thickness(0,12,0,0),Background=Brushes.White,BorderBrush=Line,Foreground=Ink };
    static StackPanel Card(Panel parent,string title)
    {
        var panel=new StackPanel();
        panel.Children.Add(Paragraph(title,18,Ink,true));
        parent.Children.Add(new Border { Child=panel,Background=Brushes.White,Padding=new Thickness(22,14,22,18),
            CornerRadius=new CornerRadius(12),Margin=new Thickness(0,14,0,0),BorderBrush=Line,BorderThickness=new Thickness(1) });
        return panel;
    }

    internal static string RequestText(string secret)
    {
        var digest=Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(secret))).ToLowerInvariant();
        return "添付の Listener-Site.zip から、ChatGPT Sites でリスナー用の参加ページを新規作成してください。既存サイトや既存DBは変更しないでください。"
            +"同梱の README.md に従い、新規の D1 とサーバー側の環境変数 LISTENER_KEY_SHA256="+digest
            +" を設定してから非公開で動作を確認してください。これは照合用の値です。接続キー本体は不要です。"
            +"一般公開する前に私の確認を取り、公開後に参加ページのルートURLを教えてください。設定できない場合は公開せず、理由を教えてください。";
    }

    void PrepareSite()
    {
        if(!canConfigure()||File.Exists(config)){RefreshStatus();return;}
        try
        {
            Directory.CreateDirectory(gateway);
            if(!File.Exists(DraftPath))
            {
                using var file=new FileStream(DraftPath,FileMode.CreateNew,FileAccess.Write,FileShare.None);
                file.Write(Encoding.ASCII.GetBytes(Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()));
            }
            var value=File.ReadAllText(DraftPath);
            if(!ValidKey(value))throw new IOException();
            draft=value;
            key.Clear();site.Clear();
            instructions.Visibility=Visibility.Visible;
            keyLabel.Visibility=key.Visibility=Visibility.Collapsed;
            registration.Header="新しい参加ページの固定URLを登録する";
            registration.IsExpanded=true;
            create.Visibility=Visibility.Collapsed;
            result.Text="";
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException)
        {
            result.Foreground=Brushes.Firebrick;
            result.Text="作成途中の接続キーを読み書きできません。保存先と pending-site.key を確認してください。";
        }
    }

    internal void ClearSecret()
    {
        draft=null;
        instructions.Visibility=Visibility.Collapsed;
        keyLabel.Visibility=key.Visibility=Visibility.Visible;
        registration.Header="作成済みの参加ページを登録する";
        hint.Text="";
        key.Clear();
        replace.IsChecked=false;
    }

    static bool ValidSite(string url) => Regex.IsMatch(url,@"\Ahttps://[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site\z")
        && Uri.TryCreate(url,UriKind.Absolute,out var parsed)&&parsed.Host.Split('.').All(label=>label.Length<=63&&!label.StartsWith('-')&&!label.EndsWith('-'));
    static bool ValidKey(string value)=>Regex.IsMatch(value,@"\A[a-f0-9]{64}\z");

    internal void RefreshStatus()
    {
        foreach(var button in choices)button.IsEnabled=canConfigure();
        choices[(int)Mode].IsChecked=true;
        localCard.Visibility=Mode==ConnectionMode.Local?Visibility.Visible:Visibility.Collapsed;
        quickCard.Visibility=Mode==ConnectionMode.Quick?Visibility.Visible:Visibility.Collapsed;
        fixedCard.Visibility=Mode==ConnectionMode.Fixed?Visibility.Visible:Visibility.Collapsed;
        toolCard.Visibility=Mode==ConnectionMode.Local?Visibility.Collapsed:Visibility.Visible;
        modeHint.Foreground=canConfigure()?Green:Brushes.SaddleBrown;
        modeHint.Text=canConfigure()?Mode switch {
            ConnectionMode.Quick=>"準備のたびに新しいURLを発行します。保存済みの固定URLとキーはそのまま残ります。",
            ConnectionMode.Fixed=>"登録した参加ページのURLを毎回使います。",
            _=>"外部から招待する場合は「かんたん接続」または「固定URL」を選んでください。"
        }:"変更するには「配信・参加管理」で「まとめて停止」を押してください。";
        RefreshTool();
        if(Mode!=ConnectionMode.Fixed)return;
        bool exists=File.Exists(config);
        string status="固定URL 未登録";
        if(exists)
        {
            status="保存済みの接続設定を確認してください";
            try
            {
                using var doc=JsonDocument.Parse(File.ReadAllText(config));
                var entry=doc.RootElement;
                if(entry.TryGetProperty("site",out var address)&&ValidSite(address.GetString()??"")&&
                   entry.TryGetProperty("key",out var secret)&&ValidKey(secret.GetString()??""))
                {
                    site.Text=address.GetString();
                    status="固定URL 登録済み  ·  "+site.Text;
                }
            }
            catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException){}
        }
        state.Foreground=Green;
        state.Text=status;
        replace.Visibility=exists?Visibility.Visible:Visibility.Collapsed;
        save.IsEnabled=canConfigure();
        create.Visibility=exists||draft!=null?Visibility.Collapsed:Visibility.Visible;
        create.IsEnabled=save.IsEnabled;
        create.Content=File.Exists(DraftPath)?"新しい参加ページの準備を再開する":"新しい参加ページを準備する";
        result.Foreground=Muted;
        result.Text=save.IsEnabled?"":"接続設定を変更するには、先に「配信・参加管理」で「まとめて停止」を押してください。";
    }

    void Save()
    {
        result.Foreground=Brushes.Firebrick;
        var url=site.Text.Trim().TrimEnd('/').ToLowerInvariant();
        var secret=draft??key.Password.Trim();
        if(!canConfigure()){RefreshStatus();return;}
        if(!ValidSite(url)){
            result.Text=!url.StartsWith("https://",StringComparison.Ordinal)
                ?"参加ページのURLを https:// から入力してください。"
                :"対応する参加ページのURLではありません。https://名前.ワークスペース.chatgpt.site の形式で、末尾のパスやクエリを除いて入力してください。";
            return;
        }
        if(!ValidKey(secret)){result.Text="接続キーは半角数字と小文字の a～f で構成された64文字です。";return;}
        var overwrite=draft==null&&replace.IsVisible&&replace.IsChecked==true;
        if(File.Exists(config)&&!overwrite){result.Text="登録済みの設定を変更する場合は、置き換えにチェックを入れてください。";return;}
        var temp=config+"."+Guid.NewGuid().ToString("N")+".tmp";
        try
        {
            Directory.CreateDirectory(gateway);
            try
            {
                File.WriteAllText(temp,JsonSerializer.Serialize(new{site=url,key=secret}));
                File.Move(temp,config,overwrite);
            }
            finally{File.Delete(temp);}
            if(draft!=null)
            {
                try{File.Delete(DraftPath);}catch(Exception e) when(e is IOException or UnauthorizedAccessException){}
            }
            ClearSecret();registration.IsExpanded=false;
            RefreshStatus();
            result.Foreground=Green;
            result.Text="接続設定を保存しました。接続先とキーの照合はまだ行っていません。";
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException)
        { result.Text="設定を保存できません。フォルダーへの書き込み権限を確認してください。"; }
    }
}
