//! GPU detection and engine choice, ported from board/gpu.mjs (detectGpus + bestEngine).
use serde_json::{json, Value};
use tokio::process::Command;


const PS: &str = r#"$k='HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
$mem=@{}; Get-ChildItem $k -EA SilentlyContinue | ? { $_.PSChildName -match '^\d{4}$' } | % { $p=Get-ItemProperty $_.PSPath -EA SilentlyContinue; if($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize'){ $mem[$p.DriverDesc]=[int64]$p.'HardwareInformation.qwMemorySize' } }
@(Get-CimInstance Win32_VideoController | ? { $_.Status -eq 'OK' } | % { [pscustomobject]@{name=$_.Name;pnp=$_.PNPDeviceID;mem=$(if($mem[$_.Name]){$mem[$_.Name]}else{[int64]$_.AdapterRAM});driver=$_.DriverVersion} }) | ConvertTo-Json -Compress"#;

// The desktop caches until Refresh. A second permanent cache would return stale adapters.

/// "Vega 8 Graphics" style names: integrated AMD.
fn vega_igpu(name: &str) -> bool {
    name.match_indices("Vega ").any(|(i, _)| {
        let rest = &name[i + 5..];
        let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
        digits > 0 && rest[digits..].starts_with(" Graphics")
    })
}

pub fn classify(name: &str, pnp: &str, mem: f64, driver: &str) -> Option<Value> {
    let p = pnp.to_ascii_uppercase();
    let vendor = if p.contains("VEN_10DE") { "nvidia" } else if p.contains("VEN_1002") { "amd" } else if p.contains("VEN_8086") { "intel" } else { return None };
    let vram = (mem / 1_048_576.0).round() as i64;
    // Integrated graphics share system RAM and are slower than the CPU path for big models.
    let integrated = (vendor == "intel" && !name.to_ascii_lowercase().contains("arc"))
        || (vendor == "amd" && (name.starts_with("AMD Radeon(TM)") || name.contains("Radeon Graphics") || vega_igpu(name)))
        || vram < 3000;
    Some(json!({ "name": name, "vendor": vendor, "vram": vram, "integrated": integrated, "driver": driver }))
}

async fn probe() -> Vec<Value> {
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", PS])
        .creation_flags_hidden()
        .kill_on_drop(true)
        .output();
    let Ok(Ok(out)) = tokio::time::timeout(std::time::Duration::from_secs(20), out).await else { return vec![] };
    let text = String::from_utf8_lossy(&out.stdout);
    let parsed: Value = serde_json::from_str(text.trim()).unwrap_or(json!([]));
    let list = match parsed { Value::Array(a) => a, Value::Null => vec![], v => vec![v] };
    list.iter()
        .filter_map(|g| {
            let s = |k: &str| g.get(k).and_then(Value::as_str).unwrap_or("").to_string();
            classify(&s("name"), &s("pnp"), g.get("mem").and_then(Value::as_f64).unwrap_or(0.0), &s("driver"))
        })
        .collect()
}

pub async fn detect() -> Vec<Value> {
    probe().await
}

pub fn best_engine(gpus: &[Value]) -> &'static str {
    let discrete: Vec<_> = gpus.iter().filter(|g| g["integrated"] != true).collect();
    if discrete.iter().any(|g| g["vendor"] == "nvidia") { "cuda" } else { "vulkan" }
}

trait Hidden {
    fn creation_flags_hidden(&mut self) -> &mut Self;
}
impl Hidden for Command {
    fn creation_flags_hidden(&mut self) -> &mut Self {
        #[cfg(windows)]
        self.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn engines() {
        let amd = classify("AMD Radeon RX 7800 XT", "PCI\\VEN_1002&DEV_747E", 17_163_091_968.0, "").unwrap();
        assert_eq!(amd["integrated"], false);
        assert_eq!(best_engine(&[amd.clone()]), "vulkan");
        let n1 = classify("NVIDIA GeForce RTX 3080", "PCI\\VEN_10DE&DEV_2206", 10_737_418_240.0, "").unwrap();
        let n2 = classify("NVIDIA GeForce RTX 4080", "PCI\\VEN_10DE&DEV_2704", 17_171_480_576.0, "").unwrap();
        assert_eq!(best_engine(&[n1, n2]), "cuda");
        let igpu = classify("AMD Radeon(TM) Graphics", "PCI\\VEN_1002&DEV_164E", 536_870_912.0, "").unwrap();
        assert_eq!(igpu["integrated"], true);
        assert!(vega_igpu("AMD Radeon Vega 8 Graphics"));
        assert!(classify("Microsoft Basic Display", "ROOT\\BasicDisplay", 0.0, "").is_none());
        assert_eq!(classify("Intel Arc A770", "PCI\\VEN_8086&DEV_56A0", 16e9, "").unwrap()["integrated"], false);
    }
}
