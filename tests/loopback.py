import asyncio, asyncssh, tempfile, os, secrets, pathlib, subprocess
registry=pathlib.Path(os.environ.get('CARGO_HOME',pathlib.Path.home()/'.cargo'))/'registry'/'src'
examples=next(registry.glob('*/ssh-key-0.7.1/tests/examples'))
test_public=asyncssh.read_public_key(examples/'id_rsa_3072.pub')
class Server(asyncssh.SSHServer):
    def begin_auth(self, username): return True
    def public_key_auth_supported(self): return True
    def validate_public_key(self, username, key):
        return username=="test" and key==test_public
    def password_auth_supported(self): return True
    def validate_password(self, username, password):
        return username == "test" and password == secret
async def shell(process):
    if process.command == "cat /etc/os-release":
        process.stdout.write("ID=debian\n")
        process.exit(0)
        return
    process.stdout.write("ready\n")
    process.stdout.write(await process.stdin.readline())
    process.exit(0)
async def main():
    with tempfile.TemporaryDirectory() as root:
        key = asyncssh.generate_private_key('ssh-ed25519')
        async with await asyncssh.create_server(Server,'127.0.0.1',0,server_host_keys=[key],
            process_factory=shell,sftp_factory=lambda ch: asyncssh.SFTPServer(ch,chroot=root)) as server:
            env=dict(os.environ, FERRO_PPK=str(examples),FERRO_TEST_PASSWORD=secret, FERRO_TEST_PORT=str(server.get_port()),FERRO_TEST_FP=key.get_fingerprint())
            command = ['cargo', 'test', '--offline', '--locked', '--manifest-path',
                       'src-tauri/Cargo.toml', '--lib', 'integration::loopback', '--', '--ignored', '--exact']
            return await asyncio.to_thread(subprocess.call, command, env=env)
secret=secrets.token_hex(24)
if os.name == "nt" and hasattr(asyncio, "Runner"):
    # Refusing a changed host key closes the socket during the handshake.
    # Windows Proactor may then raise a second reset in its shutdown callback.
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        raise SystemExit(runner.run(main()))
raise SystemExit(asyncio.run(main()))


