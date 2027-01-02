"""Run a disposable local PostgreSQL instance, bound only to loopback."""
import os, secrets, socket, subprocess, tempfile, json, time, http.client
from pathlib import Path
binary = Path(os.environ.get("PG_BIN", ".feex-data-pgtools/node_modules/@embedded-postgres/windows-x64/native/bin")).resolve()
with tempfile.TemporaryDirectory() as temp:
    db = str(Path(temp)/"cluster")
    pwd = secrets.token_hex(32)
    with socket.socket() as s:
        s.bind(("127.0.0.1",0))
        port=s.getsockname()[1]
    password_file=Path(temp)/"password"
    password_file.write_text(pwd+"\n")
    subprocess.run([binary/"initdb","-U","feex","-D",db,"--auth=scram-sha-256","--pwfile="+str(password_file),"-E","UTF8","--no-locale"],check=True)
    password_file.unlink()
    ctl=[binary/"pg_ctl","-D",db,"-w"]
    subprocess.run(ctl+["-l",str(Path(temp)/"postgres.log"),"-o",f"-h 127.0.0.1 -p {port}","start"],check=True)
    try:
        env={k:v for k,v in os.environ.items() if not k.startswith(("VIBED","FIREBASE","FEEX","SMTP","DATABASE_","PG"))}
        env["TEST_PG_URL"]=f"postgresql://feex:{pwd}@127.0.0.1:{port}/postgres"
        subprocess.run(["node","--import","tsx","tests/database.ts"],env=env,check=True)
        subprocess.run(["node","--import","tsx","--test","tests/integration.test.ts"],env=env,check=True)
        with socket.socket() as s:
            s.bind(("127.0.0.1",0))
            api_port=s.getsockname()[1]
        env.update(PORT=str(api_port), FEEX_HOSTED="true",FEEX_POSTGRES_URL=env["TEST_PG_URL"],
            FEEX_PUBLIC_ORIGIN="https://feex.example",RENDER_EXTERNAL_URL="https://api.example",
            FIREBASE_PROJECT_ID="mock",FIREBASE_WEB_API_KEY="mock",VIBED_API_KEY="vbd_test_mock",
            VIBED_WEBHOOK_SECRET=secrets.token_hex(32),VIBED_SANDBOX_ACCOUNT="mock",
            DEVNET_TEST_RECIPIENT="11111111111111111111111111111111",
            DEVNET_RECIPIENT_OWNER="So11111111111111111111111111111111111111112")
        proc=subprocess.Popen(["node","--import","tsx","apps/api/server.ts"],env=env)
        try:
            def get(path,origin="https://feex.example"):
                conn=http.client.HTTPConnection("127.0.0.1",api_port,timeout=5)
                conn.request("GET",path,headers={"Host":"api.example","Origin":origin,"X-Forwarded-Proto":"https"})
                r=conn.getresponse()
                body=r.read()
                conn.close()
                return r.status,body
            for n in range(20):
                if proc.poll() is not None:raise RuntimeError("API stopped")
                try:
                    assert get("/api/v1/health/ready")[0]==200
                    break
                except (ConnectionRefusedError,TimeoutError):time.sleep(.25)
            else:raise RuntimeError("API not ready")
            assert json.loads(get("/api/v1/workspace/config")[1])==dict(
                firebase=True,mode="VIBED_SANDBOX",hosted=True,
                google=dict(apiKey="mock",projectId="mock",authDomain="mock.firebaseapp.com"))
            assert get("/api/v1/workspace/config","https://wrong.example")[0]==403
            assert get("/workspace")[0]==404
            print("PASS hosted API startup, readiness, frontend origin and API-only routing")
        finally:
            proc.terminate()
            proc.wait(timeout=10)
    finally:
        subprocess.run(ctl+["-m","fast","stop"],check=True)
