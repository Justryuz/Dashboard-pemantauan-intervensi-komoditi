'use strict';
async function sambung(env) {
  const perlu = [
    'PBI_TENANT_ID',
    'PBI_CLIENT_ID',
    'PBI_CLIENT_SECRET',
    'PBI_WORKSPACE_ID',
    'PBI_DATASET_ID',
  ];
  const tiada = perlu.filter((k) => !env[k]);
  if (tiada.length) throw new Error('Tiada pembolehubah env: ' + tiada.join(', '));
  const tok = await fetch(
    `https://login.microsoftonline.com/${env.PBI_TENANT_ID}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: env.PBI_CLIENT_ID,
        client_secret: env.PBI_CLIENT_SECRET,
        scope: 'https://analysis.windows.net/powerbi/api/.default',
      }),
      signal: AbortSignal.timeout(30000),
    },
  );
  const tj = await tok.json().catch(() => ({}));
  if (!tok.ok) throw new Error('Token gagal: HTTP ' + tok.status + ' ' + (tj.error || ''));
  const H = { Authorization: 'Bearer ' + tj.access_token, 'Content-Type': 'application/json' };
  const base = `https://api.powerbi.com/v1.0/myorg/groups/${env.PBI_WORKSPACE_ID}/datasets/${env.PBI_DATASET_ID}`;
  const ds = await fetch(base, { headers: H })
    .then((r) => r.json())
    .catch(() => ({}));
  const tanya = async (dax, label) => {
    const r = await fetch(base + '/executeQueries', {
      method: 'POST',
      headers: H,
      body: JSON.stringify({
        queries: [{ query: dax }],
        serializerSettings: { includeNulls: true },
      }),
      signal: AbortSignal.timeout(120000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(`executeQueries (${label}) gagal: HTTP ${r.status}`);
    const t = j.results && j.results[0] && j.results[0].tables && j.results[0].tables[0];
    if (!t || t.error) throw new Error(`DAX (${label}) gagal`);
    return t.rows || [];
  };
  return { tanya, dataset: ds.name || 'FIS Version 2.1' };
}

module.exports = { sambung };
