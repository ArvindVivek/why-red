// The "image" job of deploy-scripts: fetch the base image manifest from the artifact host.
const url = process.env.ARTIFACT_URL;
console.log(`runner started ${new Date().toISOString()}`);
console.log(`==> node ${process.version}`);
console.log(`==> fetching base image manifest from ${url}`);
const res = await fetch(url);
console.log(`==> manifest status ${res.status}`);
