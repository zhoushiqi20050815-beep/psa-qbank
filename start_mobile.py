import functools
import http.server
import os
import socket
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def get_lan_ips():
    ips = []
    # Primary route IP (does not send actual traffic)
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("223.5.5.5", 80))
        primary = s.getsockname()[0]
        s.close()
        if primary and not primary.startswith("127."):
            ips.append(primary)
    except Exception:
        pass

    # Fallback: enumerate host addresses
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip.startswith(("10.", "172.", "192.168.")) and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips


def create_server(handler, start_port=8080, end_port=8095):
    for port in range(start_port, end_port + 1):
        try:
            httpd = http.server.ThreadingHTTPServer(("0.0.0.0", port), handler)
            return httpd, port
        except OSError:
            continue
    httpd = http.server.ThreadingHTTPServer(("0.0.0.0", 0), handler)
    return httpd, httpd.server_address[1]


def main():
    handler = functools.partial(QuietHandler, directory=ROOT)
    httpd, port = create_server(handler)
    ips = get_lan_ips()

    print("=" * 56)
    print("  电力系统分析 · 题库  手机端局域网服务已启动")
    print("=" * 56)
    print(f"  本地目录: {ROOT}")
    print(f"  电脑访问: http://127.0.0.1:{port}/")
    if ips:
        print(f"  手机访问: http://{ips[0]}:{port}/")
        for extra in ips[1:]:
            print(f"  备用地址: http://{extra}:{port}/")
    else:
        print(f"  未检测到局域网 IP，请确认电脑已连接 Wi-Fi（端口 {port}）")
    print("-" * 56)
    print("  使用提示:")
    print("  1. 确保手机和电脑连接在同一个 Wi-Fi（或手机开热点给电脑连）。")
    print("  2. 在手机浏览器（Safari / Chrome / Edge）打开上面的“手机访问”地址。")
    print("  3. iOS 点底部分享 -> 添加到主屏幕；Android 点右上角 -> 添加到主屏幕，")
    print("     即可获得类似原生 App 的全屏体验。")
    print("  4. 若手机打不开，请在 Windows 防火墙弹窗中勾选“允许 Python 访问”。")
    print("  5. 按 Ctrl+C 停止服务。")
    print("=" * 56)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止。")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    main()
