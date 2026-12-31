// Tras `npm install`: confirma la versión de Node y dice qué sigue.
const major = Number(process.versions.node.split('.')[0]);
if (major < 24) {
  console.error(`\nMonoficina necesita Node 24 o posterior y tienes ${process.versions.node}. Actualízalo desde https://nodejs.org y repite npm install.\n`);
  process.exit(1);
}
console.log('\nMonoficina está instalada. Ábrela con:  npm run dev\n');
