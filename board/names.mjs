// Orbitry was called Tandem before 1.5.0. A folder or file that already exists under the old name stays in use, so nothing is lost.
import fs from 'node:fs';import path from 'node:path';
export const place=(dir,name)=>{const now=path.join(dir,name),old=path.join(dir,name.replace(/^Orbitry/,'Tandem').replace(/^ORBITRY/,'TANDEM').replace(/^orbitry/,'tandem'));return !fs.existsSync(now)&&fs.existsSync(old)?old:now};
