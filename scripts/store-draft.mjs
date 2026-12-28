// Update only the two existing MSI URLs. Never publish the draft.
const env = process.env;
for (const name of ["MS_STORE_TENANT_ID", "MS_STORE_CLIENT_ID", "MS_STORE_CLIENT_SECRET",
  "MS_STORE_SELLER_ID", "MS_STORE_PRODUCT_ID", "RELEASE_TAG", "GITHUB_REPOSITORY"]) {
  if (!env[name]) throw new Error("Falta " + name);
}
if (!/^v\d+\.\d+\.\d+$/.test(env.RELEASE_TAG)) throw new Error("Etiqueta no estable");

const auth = await fetch("https://login.microsoftonline.com/" + encodeURIComponent(env.MS_STORE_TENANT_ID) + "/oauth2/v2.0/token", {
  method: "POST",
  body: new URLSearchParams({
    client_id: env.MS_STORE_CLIENT_ID,
    client_secret: env.MS_STORE_CLIENT_SECRET,
    scope: "https://api.store.microsoft.com/.default",
    grant_type: "client_credentials",
  }),
});
if (!auth.ok) throw new Error("Error de autenticación Entra ID " + auth.status);
const { access_token } = await auth.json();
const root = "https://api.store.microsoft.com/submission/v1/product/" +
  encodeURIComponent(env.MS_STORE_PRODUCT_ID) + "/packages";
async function request(method, path = "", data) {
  const response = await fetch(root + path, {
    method,
    headers: {
      Authorization: "Bearer " + access_token,
      "X-Seller-Account-Id": env.MS_STORE_SELLER_ID,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(method + " Partner Center HTTP " + response.status);
  const result = await response.json();
  if (!result.isSuccess) throw new Error(JSON.stringify(result.errors));
  return result.responseData;
}

const { packages } = await request("GET");
const changes = ["x64", "arm64"].map(arch => {
  const matches = packages.filter(p => p.architectures.length === 1 &&
    p.architectures[0].toLowerCase() === arch && /\.msi$/i.test(p.packageUrl));
  if (matches.length !== 1 || !matches[0].packageId) throw new Error("Configura un MSI para " + arch);
  const tag = env.RELEASE_TAG;
  const packageUrl = `https://github.com/${env.GITHUB_REPOSITORY}/releases/download/${tag}/AstroSSH-${tag}-windows-${arch}-store.msi`;
  return { id: matches[0].packageId, packageUrl };
});
for (const { packageUrl } of changes) {
  const res = await fetch(packageUrl, {method: "HEAD"});
  if (!res.ok) throw new Error("Descarga inaccesible " + packageUrl);
}
for (const { id, packageUrl } of changes) {
  await request("PATCH", "/" + encodeURIComponent(id), {packageUrl});
}
const result = await request("POST", "/commit");
console.log("Carga solicitada para el borrador. Verifica la validación en Partner Center.", result?.pollingUrl);
