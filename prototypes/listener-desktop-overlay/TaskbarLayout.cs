using System.Runtime.InteropServices;
using System.Drawing;
using System.Windows.Forms;

namespace ListenerDesktop;

static class TaskbarLayout
{
    const uint GetAutoHideBarEx = 0xB, GetState = 4;
    const int Gap = 4;

    [StructLayout(LayoutKind.Sequential)]
    struct AppBarData
    {
        public uint Size;
        public IntPtr Window;
        public uint Callback, Edge;
        public Native.Rect Monitor;
        public IntPtr Parameter;
    }

    [DllImport("shell32.dll")]
    static extern nuint SHAppBarMessage(uint message, ref AppBarData data);

    internal static Rectangle SafeArea(Screen screen)
    {
        var b = screen.Bounds;
        var data = new AppBarData {
            Size = (uint)Marshal.SizeOf<AppBarData>(),
            Monitor = new Native.Rect { Left = b.Left, Top = b.Top, Right = b.Right, Bottom = b.Bottom }
        };
        int edges = 0;
        // ABE_LEFT, ABE_TOP, ABE_RIGHT, ABE_BOTTOM
        for (uint edge = 0; edge < 4; edge++)
        {
            var query = data;
            query.Edge = edge;
            if (SHAppBarMessage(GetAutoHideBarEx, ref query) != 0) edges |= 1 << (int)edge;
        }
        // Some shells report auto-hide without registering a per-monitor edge.
        if (edges == 0 && (SHAppBarMessage(GetState, ref data) & 1) != 0) edges = 15;
        return Inset(b, screen.WorkingArea, edges);
    }

    internal static Rectangle Inset(Rectangle b, Rectangle work, int edges) =>
        Rectangle.Intersect(work, Rectangle.FromLTRB(
            b.Left + ((edges & 1) != 0 ? Gap : 0),
            b.Top + ((edges & 2) != 0 ? Gap : 0),
            b.Right - ((edges & 4) != 0 ? Gap : 0),
            b.Bottom - ((edges & 8) != 0 ? Gap : 0)));

    internal static Rectangle Resolve(Placement p)
    {
        var requested = new Rectangle(p.X, p.Y, p.Width, p.Height);
        var screens = Screen.AllScreens.Where(s => s.Bounds.IntersectsWith(requested)).ToArray();
        if (screens.Length == 0) return Fit(requested, SafeArea(Screen.PrimaryScreen!));
        // Keep a spanning window on both displays. Only its outer edges can be inset.
        return Fit(requested, OuterArea(screens.Select(s => (s.Bounds, SafeArea(s))).ToArray()));
    }

    internal static Rectangle OuterArea((Rectangle Bounds, Rectangle Safe)[] screens)
    {
        var outer = screens.Select(s => s.Bounds).Aggregate(Rectangle.Union);
        // For aligned monitors the more restrictive taskbar wins on each shared edge.
        return Rectangle.FromLTRB(
            screens.Where(s => s.Bounds.Left == outer.Left).Max(s => s.Safe.Left),
            screens.Where(s => s.Bounds.Top == outer.Top).Max(s => s.Safe.Top),
            screens.Where(s => s.Bounds.Right == outer.Right).Min(s => s.Safe.Right),
            screens.Where(s => s.Bounds.Bottom == outer.Bottom).Min(s => s.Safe.Bottom));
    }

    internal static Rectangle Fit(Rectangle requested, Rectangle available)
    {
        var visible = Rectangle.Intersect(requested, available);
        if (visible.Width >= 200 && visible.Height >= 80)
            return visible;
        // A narrow overlay placed inside a docked taskbar must remain usable.
        int w = Math.Min(requested.Width, available.Width), h = Math.Min(requested.Height, available.Height);
        return new Rectangle(Math.Clamp(requested.X, available.Left, available.Right - w),
            Math.Clamp(requested.Y, available.Top, available.Bottom - h), w, h);
    }
}
