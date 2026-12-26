// Tandem was called Orbitry in 1.4.1 to 1.6.2. A folder or file under that name was the one in use, so it stays in use.
import fs from 'node:fs';import path from 'node:path';
export const place=(dir,name)=>{const now=path.join(dir,name),old=path.join(dir,name.replace(/^Tandem/,'Orbitry').replace(/^TANDEM/,'ORBITRY').replace(/^tandem/,'orbitry'));return fs.existsSync(old)?old:now};
