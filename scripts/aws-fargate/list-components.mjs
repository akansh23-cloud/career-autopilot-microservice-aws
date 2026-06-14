import fs from 'node:fs';

const manifestPath = process.argv[2] || 'infra/aws-fargate/service-manifest.json';
const mode = process.argv[3] || 'all';
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const required = manifest.requiredRuntimeComponents || [];
const optional = manifest.optionalWorkers || [];
let components;
if (mode === 'required') components = required;
else if (mode === 'optional') components = optional;
else components = [...required, ...optional];

for (const c of components) {
  console.log([c.name, c.dockerfile, c.context || '.', c.port || 0, c.healthPath || '', c.type || ''].join('|'));
}
