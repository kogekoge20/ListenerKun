using System.IO;
using System.Text;
using System.Windows.Media;
using System.Windows.Media.Imaging;

// Independent reader for pristine, upright V4-M and V8-M invitation bitmaps.
// Reject damage instead of trying to repair it, so rendering regressions fail.
internal static class ReadQr
{
    static void Check(bool ok, string field)
    {
        if (!ok) throw new InvalidDataException("Invalid QR " + field);
    }

    internal static string Decode(BitmapSource bitmap)
    {
        int width = bitmap.PixelWidth;
        Check(width == bitmap.PixelHeight, "shape");
        var gray = new FormatConvertedBitmap(bitmap, PixelFormats.Gray8, null, 0);
        var pixels = new byte[width * width];
        gray.CopyPixels(pixels, width, 0);
        int left = Array.FindIndex(pixels, p => p < 128) % width;
        int scale = left / 4;
        Check(scale > 0 && width % scale == 0, "scale");
        int n = width / scale - 8;
        Check(n is 33 or 49, "version");
        int At(int x, int y) => pixels[((y + 4) * width + x + 4) * scale] < 128 ? 1 : 0;
        for (int y = 0; y < width; y++)
        for (int x = 0; x < width; x++)
        {
            int col = x / scale - 4, row = y / scale - 4;
            bool dark = col >= 0 && col < n && row >= 0 && row < n && At(col, row) == 1;
            Check((pixels[y * width + x] < 128) == dark, "module or margin");
        }

        void Square(int cx, int cy, int radius)
        {
            for (int y = -radius; y <= radius; y++)
            for (int x = -radius; x <= radius; x++)
                Check(At(cx + x, cy + y) == (Math.Max(Math.Abs(x), Math.Abs(y)) == radius - 1 ? 0 : 1), "locator");
        }
        Square(3, 3, 3); Square(n - 4, 3, 3); Square(3, n - 4, 3);
        var alignment = n == 33 ? new[] { (26,26) } : new[] { (24,6),(6,24),(24,24),(42,24),(24,42),(42,42) };
        foreach (var (x,y) in alignment) Square(x,y,2);
        for (int k = 8; k <= n - 9; k++)
            Check(At(k,6) == 1 - k % 2 && At(6,k) == 1 - k % 2, "timing");
        // Verify BCH remainders independently of any encoder lookup tables.
        static bool Valid(int word, int polynomial, int degree)
        {
            for (int i = 17; i >= degree; i--)
                if ((word & (1 << i)) != 0) word ^= polynomial << (i - degree);
            return word == 0;
        }
        if (n == 49)
        {
            int version = 0;
            for (int i = 17; i >= 0; i--)
            {
                int a = n - 11 + i % 3, b = i / 3;
                Check(At(a,b) == At(b,a), "version copy");
                version = version * 2 + At(a,b);
            }
            Check(version >> 12 == 8 && Valid(version,0x1f25,12), "version bits");
        }

        int format = 0, copy = 0;
        foreach (int x in new[] { 0,1,2,3,4,5,7,8 }) format = format * 2 + At(x,8);
        foreach (int y in new[] { 7,5,4,3,2,1,0 }) format = format * 2 + At(8,y);
        for (int y = n - 1; y >= n - 7; y--) copy = copy * 2 + At(8,y);
        for (int x = n - 8; x < n; x++) copy = copy * 2 + At(x,8);
        int mask = (format ^ 0x5412) >> 10;
        Check(format == copy && mask < 8 && Valid(format ^ 0x5412,0x537,10) && At(8,n-8) == 1, "format M");

        bool Reserved(int x, int y) =>
            x == 6 || y == 6 || y < 9 && (x < 9 || x >= n-8) || x < 9 && y >= n-8 ||
            n == 49 && (x < 6 && y >= n-11 || y < 6 && x >= n-11) ||
            alignment.Any(c => Math.Abs(c.Item1-x) <= 2 && Math.Abs(c.Item2-y) <= 2);
        var bits = new List<int>();
        bool up = true;
        for (int right = n - 1; right > 0; right -= 2, up = !up)
        {
            if (right == 6) right--;
            for (int i = 0; i < n; i++)
            for (int x = right; x >= right - 1; x--)
            {
                int y = up ? n - 1 - i : i;
                if (Reserved(x,y)) continue;
                int test = mask switch {
                    0 => (x+y)%2, 1 => y%2, 2 => x%3, 3 => (x+y)%3,
                    4 => (y/2+x/3)%2, 5 => x*y%2 + x*y%3,
                    6 => (x*y%2 + x*y%3)%2, _ => ((x+y)%2 + x*y%3)%2
                };
                bits.Add(At(x,y) ^ (test == 0 ? 1 : 0));
            }
        }
        int pos = 0;
        int ReadByte()
        {
            int value = 0;
            for (int i = 0; i < 8; i++) value = value * 2 + bits[pos++];
            return value;
        }
        int parity = n == 33 ? 18 : 22;
        var sizes = n == 33 ? new[] { 32,32 } : new[] { 38,38,39,39 };
        var blocks = sizes.Select(len => new int[len + parity]).ToArray();
        for (int i = 0; i < sizes.Max(); i++)
            for (int j = 0; j < sizes.Length; j++)
                if (i < sizes[j]) blocks[j][i] = ReadByte();
        for (int i = 0; i < parity; i++)
            foreach (var block in blocks) block[block.Length - parity + i] = ReadByte();
        Check(bits.Count - pos == (n == 33 ? 7 : 0) && bits.Skip(pos).All(b => b == 0), "remainder");

        // Each received polynomial must vanish at every prescribed Reed-Solomon root.
        foreach (var block in blocks)
        for (int root = 0; root < parity; root++)
        {
            int value = 0;
            foreach (int symbol in block)
            {
                for (int j = 0; j < root; j++) value = (value << 1) ^ (value >= 128 ? 0x11d : 0);
                value ^= symbol;
            }
            Check(value == 0, "parity");
        }
        var data = blocks.SelectMany(b => b.SkipLast(parity)).ToArray();
        int length = (data[0] & 15) * 16 + (data[1] >> 4);
        Check(data[0] >> 4 == 4 && length <= data.Length - 2 && (data[length + 1] & 15) == 0, "byte segment");
        var bytes = new byte[length];
        for (int i = 0; i < length; i++) bytes[i] = (byte)((data[i+1] & 15) * 16 + (data[i+2] >> 4));
        return Encoding.ASCII.GetString(bytes);
    }
}
