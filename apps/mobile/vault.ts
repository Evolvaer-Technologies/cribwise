import * as SecureStore from "expo-secure-store";
import { getRandomBytesAsync, digestStringAsync, CryptoDigestAlgorithm } from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";
import { change, type Repository } from "./viewings";

export async function openVault(project:string, owner:string, memory=false):Promise<Repository & {close:()=>Promise<void>}> {
  const scope=await digestStringAsync(CryptoDigestAlgorithm.SHA256,project+"|"+owner);
  const name="viewings."+scope;
  let key=memory ? null : await SecureStore.getItemAsync(name);
  if(!key) {
    key=Array.from(await getRandomBytesAsync(32),v=>v.toString(16).padStart(2,"0")).join("");
    if(!memory) await SecureStore.setItemAsync(name,key,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
  }
  if(!/^[a-f0-9]{64}$/.test(key)) throw Error("Invalid key");
  const db=await openDatabaseAsync(memory ? ":memory:" : name+".db",{useNewConnection:true});
  try {
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    if (!(await db.getFirstAsync<{cipher_version:string}>("PRAGMA cipher_version"))?.cipher_version)
      throw Error("Encrypted storage required");
    await db.execAsync("PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
    return {
      async put(row) {
        await db.runAsync("INSERT OR REPLACE INTO records VALUES (?,?)",row.id,JSON.stringify(change.parse(row)));
      },
      async list(){
        const rows=await db.getAllAsync<{data:string}>("SELECT data FROM records ORDER BY rowid DESC");
        return rows.map(row=>change.parse(JSON.parse(row.data)));
      },
      close:()=>db.closeAsync(),
    };
  } catch(error){ await db.closeAsync(); throw error; }
}
