"""Private, single-conversion LibreOffice worker. No persistent user profiles."""
import errno
import sys
import hmac
import os
import signal
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path


def convert(extension, content):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        profile = root / "profile"
        (profile / "user").mkdir(parents=True)
        (profile / "user/registrymodifications.xcu").write_text(
            '<oor:items xmlns:oor="http://openoffice.org/2001/registry">'
            '<item oor:path="/org.openoffice.Office.Common/Security/Scripting">'
            '<prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>'
            '</item></oor:items>'
        )
        source = root / ("file." + extension)
        source.write_bytes(content)
        proc = subprocess.Popen(
            ["soffice", "-env:UserInstallation=" + profile.as_uri(), "--headless",
             "--norestore", "--convert-to", "pdf", "--outdir", directory, str(source)],
            env={"HOME": directory, "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "TMPDIR": directory},
            cwd=directory, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            status = proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
            raise
        pdf = root / "file.pdf"
        if status or not pdf.is_file() or pdf.stat().st_size > 20971520:
            raise ValueError("Invalid conversion output")
        return pdf.read_bytes()


def convert_from_pipe(extension):
    # The Heroku gateway supplies only the input bytes. Allow local IPC for
    # LibreOffice but prevent the converter from opening network sockets.
    import seccomp
    import socket
    import resource

    if extension not in ("doc", "docx", "ppt", "pptx"):
        raise ValueError("Unsupported document")
    content = sys.stdin.buffer.read(10485761)
    if not 0 < len(content) <= 10485760:
        raise ValueError("Invalid document size")
    resource.setrlimit(resource.RLIMIT_FSIZE, (64 * 1024**2, 64 * 1024**2))
    policy = seccomp.SyscallFilter(defaction=seccomp.ALLOW)
    policy.add_rule(seccomp.ERRNO(errno.EPERM), "socket", seccomp.Arg(0, seccomp.NE, socket.AF_UNIX))
    policy.load()
    sys.stdout.buffer.write(convert(extension, content))


class Converter(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(25)

    def do_POST(self):
        token = os.environ.get("PREVIEW_API_TOKEN")
        if token and not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token):
            return self.send_error(403)
        if self.path not in ("/doc", "/docx", "/ppt", "/pptx"):
            return self.send_error(404)
        size = self.headers.get("Content-Length", "")
        if not size.isdecimal() or len(size) > 8 or not 0 < int(size) <= 10485760:
            return self.send_error(413)
        try:
            data = convert(self.path[1:], self.rfile.read(int(size)))
        except subprocess.TimeoutExpired:
            return self.send_error(504)
        except (ValueError, OSError):
            return self.send_error(422)
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    if len(sys.argv) == 2:
        convert_from_pipe(sys.argv[1])
    else:
        HTTPServer(("", int(os.environ.get("PORT", "8080"))), Converter).serve_forever()
