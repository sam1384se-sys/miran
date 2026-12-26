package lol.sam4.miran;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.security.KeyFactory;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/** Talking to the server without a web page. Plain Java, so it can be tested on a computer. */
final class Wire {
    /** The same system on two unrelated domains. The key proves an address is really ours: an expired domain can be bought by a stranger. */
    static String[] hosts = { "miran.sam4.lol", "miran.saman84.loc.cc" };
    static final String KEY = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXOroEw4A8W3zqNTMCEeRM1bfD427e3SN8t4ySKj1Q+X7P5c0ZnhCFcYV1Ibz+JJV095oM9q2r2qWEmSoHDFMhg==";
    /** Only the tests on a computer turn this off. */
    static boolean tls = true;

    static final class Reply { int code; String body = ""; }

    private Wire() { }

    static String base(String host) { return (tls ? "https://" : "http://") + host; }

    static byte[] read(InputStream in, int max) throws IOException {
        try { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) { o.write(b, 0, n); if (o.size() > max) throw new IOException("too long"); } return o.toByteArray(); } finally { in.close(); }
    }

    static Reply get(String host, String path, String cookie, int timeout) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base(host) + path).openConnection();
        try {
            c.setConnectTimeout(timeout); c.setReadTimeout(timeout); c.setUseCaches(false); c.setInstanceFollowRedirects(false);
            if (cookie != null) c.setRequestProperty("Cookie", cookie);
            Reply r = new Reply(); r.code = c.getResponseCode();
            if (r.code == 200) r.body = new String(read(c.getInputStream(), 1000000), "UTF-8");
            return r;
        } finally { c.disconnect(); }
    }

    static byte[] unbase64(String s) {
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        ByteArrayOutputStream o = new ByteArrayOutputStream(); int bits = 0, n = 0;
        for (char ch : s.toCharArray()) { int v = abc.indexOf(ch); if (v < 0) continue; bits = bits << 6 | v; n += 6; if (n >= 8) { n -= 8; o.write(bits >> n & 255); } }
        return o.toByteArray();
    }

    /** The server sends the two halves of the signature side by side; Java wants them as two DER numbers. */
    static byte[] der(byte[] raw) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (int h = 0; h < 2; h++) { int a = h * 32, end = a + 32; while (a < end - 1 && raw[a] == 0) a++; boolean pad = raw[a] < 0; o.write(2); o.write(end - a + (pad ? 1 : 0)); if (pad) o.write(0); o.write(raw, a, end - a); }
        byte[] in = o.toByteArray(), out = new byte[in.length + 2]; out[0] = 0x30; out[1] = (byte) in.length; System.arraycopy(in, 0, out, 2, in.length); return out;
    }

    static final int OK = 0, WRONG = 1, DOWN = 2;

    /** OK: ours. WRONG: somebody else, or broken. DOWN: no answer. */
    static int hello(String host) {
        String n = UUID.randomUUID().toString(); Reply r;
        try { r = get(host, "/api/hello?n=" + n, null, 6000); } catch (IOException e) { return DOWN; }
        try {
            Matcher m = Pattern.compile("\"sig\":\"([A-Za-z0-9+/=]+)\"").matcher(r.body); if (r.code != 200 || !m.find()) return WRONG;
            byte[] raw = unbase64(m.group(1)); if (raw.length != 64) return WRONG;
            Signature s = Signature.getInstance("SHA256withECDSA");
            s.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(unbase64(KEY))));
            s.update(("miran|" + host + "|" + n).getBytes("UTF-8")); return s.verify(der(raw)) ? OK : WRONG;
        } catch (Exception e) { return WRONG; }
    }

    /** A small WebSocket client: the server sends "n" when there is news and answers "p" with "o". */
    static final class Live {
        private final Socket s; private final InputStream in; private final OutputStream out; volatile long heard = System.nanoTime();

        Live(String host, String cookie) throws IOException {
            String name = host; int port = tls ? 443 : 80, c = host.indexOf(':'); if (c > 0) { name = host.substring(0, c); port = Integer.parseInt(host.substring(c + 1)); }
            Socket raw = new Socket();
            try {
                raw.connect(new InetSocketAddress(name, port), 10000); raw.setSoTimeout(15000);
                if (tls) { SSLSocket t = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(raw, name, port, true); t.startHandshake(); if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(name, t.getSession())) throw new IOException("certificate"); s = t; } else s = raw;
                in = s.getInputStream(); out = s.getOutputStream();
                out.write(("GET /api/live HTTP/1.1\r\nHost: " + host + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: " + key() + "\r\nCookie: " + cookie + "\r\n\r\n").getBytes("ISO-8859-1")); out.flush();
                StringBuilder h = new StringBuilder(); while (h.indexOf("\r\n\r\n") < 0) { int b = in.read(); if (b < 0 || h.length() > 16000) throw new IOException("handshake"); h.append((char) b); }
                if (!h.toString().startsWith("HTTP/1.1 101")) throw new IOException(h.substring(0, Math.min(20, h.length())));
                s.setSoTimeout(1500000);
            } catch (IOException e) { raw.close(); throw e; }
        }

        private static String key() {
            byte[] b = new byte[16]; new SecureRandom().nextBytes(b); String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; StringBuilder o = new StringBuilder();
            for (int i = 0; i < 15; i += 3) { int v = (b[i] & 255) << 16 | (b[i + 1] & 255) << 8 | b[i + 2] & 255; for (int k = 18; k >= 0; k -= 6) o.append(abc.charAt(v >> k & 63)); }
            return o.append(abc.charAt((b[15] & 255) >> 2)).append(abc.charAt((b[15] & 3) << 4)).append("==").toString();
        }

        private void send(int op, byte[] d) throws IOException {
            byte[] m = new byte[4], f = new byte[6 + d.length]; new SecureRandom().nextBytes(m); f[0] = (byte) (128 | op); f[1] = (byte) (128 | d.length); System.arraycopy(m, 0, f, 2, 4);
            for (int i = 0; i < d.length; i++) f[6 + i] = (byte) (d[i] ^ m[i & 3]);
            synchronized (out) { out.write(f); out.flush(); }
        }

        void ping() throws IOException { send(1, new byte[] { 'p' }); }

        private int one() throws IOException { int b = in.read(); if (b < 0) throw new IOException("closed"); return b; }

        /** Waits for the next message. Throws when the connection ends. */
        String read() throws IOException {
            while (true) {
                int op = one() & 15, len = one() & 127; if (len == 126) len = one() << 8 | one(); else if (len == 127) throw new IOException("too long");
                byte[] d = new byte[len]; for (int i = 0; i < len; i++) d[i] = (byte) one();
                heard = System.nanoTime();
                if (op == 8) throw new IOException("closed"); if (op == 9) { send(10, len < 126 ? d : new byte[0]); continue; } if (op == 1) return new String(d, "UTF-8");
            }
        }

        void close() { try { s.close(); } catch (IOException e) { /* already closed */ } }
    }
}
