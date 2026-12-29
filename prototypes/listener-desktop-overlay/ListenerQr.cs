using System;
using System.Linq;

namespace ListenerDesktop;

// QR Code Model 2, byte mode, error correction M. The view supplies the four-module border.
internal static class ListenerQr
{
    internal static bool[,] Encode(string url)
    {
        if (string.IsNullOrEmpty(url) || url.Length > 152 || url.Any(c => c > 127))
            throw new ArgumentException("QRコードに変換できるURLではありません。", nameof(url));

        // Version 4-M for ordinary links, 8-M for long hostnames.
        bool small = url.Length <= 62;
        int size = small ? 33 : 49;
        var words = Codewords(url, small ? new[] {32,32} : new[] {38,38,39,39}, small ? 18 : 22);
        var modules = new bool[size,size];
        var reserved = new bool[size,size];
        void Mark(int x, int y, bool black)
        {
            modules[y,x] = black;
            reserved[y,x] = true;
        }
        void Target(int cx, int cy, int radius)
        {
            for (int y = Math.Max(0,cy-radius); y <= Math.Min(size-1,cy+radius); y++)
                for (int x = Math.Max(0,cx-radius); x <= Math.Min(size-1,cx+radius); x++)
                {
                    int d = Math.Max(Math.Abs(cx-x),Math.Abs(cy-y));
                    Mark(x,y,radius == 4 ? d == 3 || d <= 1 : d != 1);
                }
        }
        for (int i = 0; i < size; i++)
        {
            Mark(i,6,i%2 == 0);
            Mark(6,i,i%2 == 0);
        }
        Target(3,3,4);
        Target(size-4,3,4);
        Target(3,size-4,4);
        var centers = small ? new[] {6,26} : new[] {6,24,42};
        foreach (int y in centers)
            foreach (int x in centers)
                if (!(x == 6 && (y == 6 || y == size-7)) && !(y == 6 && x == size-7))
                    Target(x,y,2);

        if (!small)
            for (int i = 0; i < 18; i++)
            {
                bool bit = (0x085bc & (1 << i)) != 0; // Version 8 with BCH check bits.
                Mark(size-11+i%3,i/3,bit);
                Mark(i/3,size-11+i%3,bit);
            }

        // Both copies of the format information, skipping the timing lines.
        int[] formats = {0x5412,0x5125,0x5e7c,0x5b4b,0x45f9,0x40ce,0x4f97,0x4aa0};
        void Format(int mask)
        {
            for (int i = 0; i < 15; i++)
            {
                bool bit = (formats[mask] & (1 << i)) != 0;
                if (i <= 7) Mark(8,i < 6 ? i : i+1,bit);
                else Mark(i == 8 ? 7 : 14-i,8,bit);
                if (i < 8) Mark(size-1-i,8,bit);
                else Mark(8,size-15+i,bit);
            }
            Mark(8,size-8,true);
        }

        int bestScore = int.MaxValue;
        bool[,]? best = null;
        for (int mask = 0; mask < 8; mask++)
        {
            Format(mask);
            int index = 0;
            bool up = true;
            for (int right = size-1; right > 0; right -= 2)
            {
                if (right == 6) right--;
                for (int row = 0; row < size; row++)
                {
                    int y = up ? size-1-row : row;
                    for (int x = right; x >= right-1; x--)
                    {
                        if (reserved[y,x]) continue;
                        bool data = index < words.Length*8 && (words[index/8] & (128 >> (index%8))) != 0;
                        modules[y,x] = data ^ Mask(mask,x,y);
                        index++;
                    }
                }
                up = !up;
            }
            if (index != words.Length*8 + (small ? 7 : 0)) throw new InvalidOperationException();
            int score = Penalty(modules,size);
            if (score >= bestScore) continue;
            bestScore = score;
            best = (bool[,])modules.Clone();
        }
        return best!;
    }

    static int[] Codewords(string url, int[] lengths, int parity)
    {
        // Four mode bits, eight length bits, ASCII bytes and a four-bit terminator.
        int[] data = new int[lengths.Sum()];
        data[0] = 0x40 | (url.Length >> 4);
        data[1] = (url.Length & 15) << 4;
        for (int i = 0; i < url.Length; i++)
        {
            data[i+1] |= url[i] >> 4;
            data[i+2] = (url[i] & 15) << 4;
        }
        for (int i = url.Length+2; i < data.Length; i++)
            data[i] = (i-url.Length)%2 == 0 ? 0xec : 0x11;

        // Reed-Solomon generator and division in GF(256), highest coefficient first.
        static int Multiply(int a, int b)
        {
            int value = 0;
            while (b > 0)
            {
                if ((b & 1) != 0) value ^= a;
                b >>= 1;
                a <<= 1;
                if (a >= 256) a ^= 0x11d;
            }
            return value;
        }
        int[] generator = new int[parity+1];
        generator[0] = 1;
        for (int i = 1, root = 1; i <= parity; i++, root = Multiply(root,2))
            for (int j = i; j >= 1; j--)
                generator[j] ^= Multiply(generator[j-1],root);

        var blocks = new int[lengths.Length][];
        int start = 0;
        for (int b = 0; b < blocks.Length; b++)
        {
            int count = lengths[b];
            var block = blocks[b] = new int[count+parity];
            Array.Copy(data,start,block,0,count);
            for (int i = 0; i < count; i++)
                for (int j = 1; j <= parity; j++)
                    block[i+j] ^= Multiply(block[i],generator[j]);
            Array.Copy(data,start,block,0,count);
            start += count;
        }
        int[] output = new int[data.Length+parity*blocks.Length];
        int p = 0;
        for (int i = 0; i < lengths.Max(); i++)
            for (int b = 0; b < blocks.Length; b++)
                if (i < lengths[b]) output[p++] = blocks[b][i];
        for (int i = 0; i < parity; i++)
            for (int b = 0; b < blocks.Length; b++)
                output[p++] = blocks[b][lengths[b]+i];
        return output;
    }

    static bool Mask(int m, int x, int y) => m switch {
        0 => (x+y)%2 == 0,
        1 => y%2 == 0,
        2 => x%3 == 0,
        3 => (x+y)%3 == 0,
        4 => (y/2+x/3)%2 == 0,
        5 => x*y%2+x*y%3 == 0,
        6 => (x*y%2+x*y%3)%2 == 0,
        _ => ((x+y)%2+x*y%3)%2 == 0
    };

    static int Penalty(bool[,] m, int n)
    {
        int score = 0, black = 0;
        for (int i = 0; i < n; i++)
        {
            for (int j = 0; j < n; j++)
            {
                bool color = m[i,j];
                if (color) black++;
                if (i > 0 && j > 0 && color == m[i-1,j] && color == m[i,j-1] && color == m[i-1,j-1]) score += 3;
            }
            for (int axis = 0; axis < 2; axis++)
            {
                int pattern = 0, run = 0;
                bool previous = false;
                for (int j = 0; j < n+4; j++)
                {
                    bool color = j < n && (axis == 0 ? m[i,j] : m[j,i]);
                    pattern = ((pattern << 1) | (color ? 1 : 0)) & 2047;
                    if (pattern is 0b00001011101 or 0b10111010000) score += 40;
                    if (j >= n) continue;
                    run = color == previous ? run+1 : 1;
                    if (run >= 5) score += run == 5 ? 3 : 1;
                    previous = color;
                }
            }
        }
        return score + 10*(Math.Abs(20*black-10*n*n)/(n*n));
    }
}
