# HTTPS এবং TLS Configuration

Relay-এর সব local network listener defaultভাবে loopback-এ থাকবে। Dashboard এবং optional MCP HTTP transport
certificate/key PEM file দিয়ে HTTPS চালাতে পারে।

## Environment variables

উভয় মান একইভাবে set করতে হবে:

```powershell
$env:RELAY_HTTPS_CERT_PATH="D:\Relay\certs\relay-cert.pem"
$env:RELAY_HTTPS_KEY_PATH="D:\Relay\certs\relay-key.pem"
```

Certificate/key pair missing বা unreadable হলে server start হবে না। শুধুমাত্র certificate অথচ key missing
থাকলেও startup fail হবে। TLS version minimum TLS 1.2।

## Windows certificate trust

- Certificate-owner এবং browser/ChatGPT bridge-এর trust store অবশ্যই certificate issuer/localhost identity trust করবে।
- Private key user-readable কিন্তু অন্য account-এর কাছে readable হবে না।
- Certificate renewal শেষে Relay restart বা controlled process reload করতে হবে।
- Certificate validation disable করার configuration Relay-এ রাখা হয় না।

## Default fallback

Certificate pair না থাকলে local-only development HTTP fallback চালু থাকে। এটি শুধু 127.0.0.1, localhost বা
::1-এ bind করবে। Loopback HTTP একটি local network surface হলেও HTTP হিসেবে চিহ্নিত থাকবে এবং Bearer auth
এবং Origin validation রাখা হবে।

## External connections

- Telegram: HTTPS, token secure credential store থেকে।
- ChatGPT remote bridge: একটি supported authenticated MCP tunnel/connector দরকার; localhost direct না।
- Claude/Codex/Gemini CLI: stdio/local IPC; HTTPS না।
- SQLite: local driver/filesystem access; network TLS প্রযোজ্য না।
