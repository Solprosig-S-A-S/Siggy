"""Inspect Git's source file list without printing credentials or scanning ignored secrets."""
from pathlib import Path
import base64
import json
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
result = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=root, capture_output=True, check=True)
paths = sorted(set(name for name in result.stdout.decode('utf-8').split('\0') if name))
patterns = {
    'Google API key': re.compile(r'AIza[\w-]{30,}'),
    'Gemini credential': re.compile(r'AQ\.[\w-]{32,}'),
    'Supabase secret': re.compile(r'sb_secret_[\w-]{16,}'),
    'Resend secret': re.compile(r'\bre_[A-Za-z0-9]{25,}\b'),
    'Private key': re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    'AWS access key': re.compile(r'\bAKIA[A-Z0-9]{16}\b'),
}
findings = []
for name in paths:
    path = root / name
    if not path.is_file() or path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp', '.ico', '.woff', '.woff2', '.pdf'}:
        continue
    try:
        content = path.read_text(encoding='utf-8')
    except (UnicodeError, OSError):
        continue
    for label, pattern in patterns.items():
        for match in pattern.finditer(content):
            findings.append({'file': name, 'line': content.count('\n', 0, match.start()) + 1, 'kind': label})
    for match in re.finditer(r'eyJ[\w-]+\.[\w-]+\.[\w-]{10,}', content):
        try:
            encoded = match.group().split('.')[1]
            payload = json.loads(base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4)))
            if payload.get('role') == 'service_role':
                findings.append({'file': name, 'line': content.count('\n', 0, match.start()) + 1, 'kind': 'Privileged Supabase JWT'})
        except (ValueError, UnicodeError):
            pass
print(json.dumps({'source_files': len(paths), 'findings': findings}, ensure_ascii=False))
sys.exit(1 if findings else 0)
