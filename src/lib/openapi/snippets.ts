import type { HttpMethod } from './types';

function shellEscape(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function generateCurl(
  method: HttpMethod,
  url: string,
  headers: Record<string, string>,
  body: string
): string {
  const upper = method.toUpperCase();
  const lines = [`curl -X ${upper} ${shellEscape(url)}`];
  for (const [k, v] of Object.entries(headers)) {
    lines.push(`  -H ${shellEscape(`${k}: ${v}`)}`);
  }
  if (body.trim() && upper !== 'GET' && upper !== 'HEAD') {
    lines.push(`  -d ${shellEscape(body.trim())}`);
  }
  return lines.join(' \\\n');
}

export function generateFetchSnippet(
  method: HttpMethod,
  url: string,
  headers: Record<string, string>,
  body: string
): string {
  const upper = method.toUpperCase();
  const opts: string[] = [`  method: '${upper}'`];
  if (Object.keys(headers).length > 0) {
    const headerLines = Object.entries(headers)
      .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
      .join(',\n');
    opts.push(`  headers: {\n${headerLines},\n  }`);
  }
  if (body.trim() && upper !== 'GET' && upper !== 'HEAD') {
    try {
      const parsed = JSON.parse(body);
      opts.push(`  body: JSON.stringify(${JSON.stringify(parsed, null, 2).replace(/\n/g, '\n  ')})`);
    } catch {
      opts.push(`  body: ${JSON.stringify(body)}`);
    }
  }
  return `const response = await fetch(${JSON.stringify(url)}, {\n${opts.join(',\n')},\n});\n\nconst data = await response.json();\nconsole.log(response.status, data);`;
}

export function generatePythonSnippet(
  method: HttpMethod,
  url: string,
  headers: Record<string, string>,
  body: string
): string {
  const lower = method.toLowerCase();
  const lines = ['import requests', ''];
  lines.push(`url = ${JSON.stringify(url)}`);
  if (Object.keys(headers).length > 0) {
    lines.push(`headers = ${JSON.stringify(headers, null, 2)}`);
  }
  const args = ['url'];
  if (Object.keys(headers).length > 0) args.push('headers=headers');
  if (body.trim() && lower !== 'get' && lower !== 'head') {
    try {
      const parsed = JSON.parse(body);
      lines.push(`payload = ${JSON.stringify(parsed, null, 2).replace(/true/g, 'True').replace(/false/g, 'False').replace(/null/g, 'None')}`);
      args.push('json=payload');
    } catch {
      lines.push(`data = ${JSON.stringify(body)}`);
      args.push('data=data');
    }
  }
  lines.push('');
  lines.push(`response = requests.${lower}(${args.join(', ')})`);
  lines.push('print(response.status_code, response.json())');
  return lines.join('\n');
}

export function generateHttpieSnippet(
  method: HttpMethod,
  url: string,
  headers: Record<string, string>,
  body: string
): string {
  const upper = method.toUpperCase();
  const parts = [`http ${upper} ${shellEscape(url)}`];
  for (const [k, v] of Object.entries(headers)) {
    parts.push(`  ${shellEscape(`${k}:${v}`)}`);
  }
  if (body.trim() && upper !== 'GET' && upper !== 'HEAD') {
    return `echo ${shellEscape(body.trim())} | ${parts.join(' \\\n')}`;
  }
  return parts.join(' \\\n');
}
