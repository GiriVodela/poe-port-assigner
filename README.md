# PoE Port Assigner

A static web tool that assigns PoE **Powered Devices (PDs)** to ports on **Power Sourcing Equipment (PSE / PoE switches)**. Upload a PSE list and a PD list as CSV files. The tool places every device it can, explains the ones it can't, and lets you download the port schedule as CSV.

Everything runs in your browser. There is no backend, and your CSVs never leave your computer. The only external file is the PapaParse CSV library, loaded from a CDN; to remove that dependency, see [Running fully offline](#running-fully-offline).

---

## How it works

### Rules

1. **Standard match.** A PD goes only on a PSE whose PoE standard is the same as or higher than the PD's (af → at → bt Type 3 → bt Type 4).
2. **Per-port power.** The PD's required watts must not exceed the PSE's *Max W per port*. If that column is missing, the standard's limit is used: 15.4 / 30 / 60 / 90 W.
3. **Port count.** Automatic assignment never exceeds a PSE's PoE port count. Ports listed in `Used_Ports` are skipped.
4. **Power budget.** Automatic assignment never takes a PSE over its budget, or over the **safety limit** (80% by default) when that option is on.
   - *Budget by → Device power* uses each PD's real wattage.
   - *Budget by → Class allocation* reserves the full class power (15.4 / 30 / 60 / 90 W), which is how many switches allocate power when LLDP isn't used.
5. **Location priority.** With *Prefer same rack / location / VLAN* on, each PD goes to the compatible PSE that matches it best: same Rack/IDF first, then same Location, then same VLAN, then the same first part of the location path (for example `Ground Floor\...`).
6. **Order.** Fixed assignments and manual overrides are placed first. The remaining PDs are placed hardest-first (highest standard, then highest power), then grouped by location. *Pack* fills switches in the order they appear in the PSE list. *Balance* spreads the load evenly across switches.
7. **Unassigned devices are explained.** The reason shown is the most fundamental one:
   - **Standard mismatch:** no PSE supports the PD's standard.
   - **Per-port power:** the PD needs more watts than any compatible port provides.
   - **No free ports:** every compatible PSE is out of ports.
   - **Insufficient power budget:** the reason message shows the largest headroom left on any switch.

Manual overrides made with the table dropdown are kept when you re-run or change the rules. If an override breaks a rule (wrong standard, over budget, no free port), the row is flagged **Warning** and says why.

### Outputs

| Button | File | Columns |
|---|---|---|
| Download assignments CSV | `poe_assignments_YYYY-MM-DD.csv` | PD_ID, Device_Type, PD_Location, PD_Rack, Required_PoE_Standard, Required_Power_W, Assigned_PSE_ID, Assigned_Port_Number, Port_Label, Port_ID, Power_Consumed_W, Remaining_PSE_Budget_W, Status, Notes |
| Unassigned CSV | `poe_unassigned_YYYY-MM-DD.csv` | PD_ID, Device_Type, Location, Rack, Required_Power_W, Required_PoE_Standard, Reason |
| Switch summary CSV | `poe_pse_summary_YYYY-MM-DD.csv` | PSE_ID, Location, Supported_PoE_Standard, Max_Watts_Per_Port, Max_Power_Budget_W, Safety_Limit_W, Load_W, Utilization_Pct, Remaining_W, Ports_Used, Total_PoE_Ports |

---

## CSV templates

Header names don't have to match exactly. The tool recognises common variations (case, spaces and underscores are ignored). You can also fix any column under **Column mapping** after you load a file. Columns marked * are required.

### PSE list (`samples/pse_list.csv`)

```csv
PSE_ID,Location,Rack,Total_PoE_Ports,Max_Power_Budget_W,Max_Watts_Per_Port,Supported_PoE_Standard,Port_Label_Prefix,First_Port_ID
SW-MDF-01,Basement,MDF,24,370,30,802.3at,POE-,1
SW-IDF-GF,Ground Floor,IDF-GF,16,240,30,802.3at,POE-,1
SW-IDF-FF,First Floor,IDF-FF,8,124,30,802.3at,POE-,1
SW-BT-01,Basement,MDF,8,480,90,802.3bt Type 4,POE-,1
```

| Column | Meaning |
|---|---|
| `PSE_ID` * | Switch name or ID |
| `Total_PoE_Ports` * | Number of PoE-capable ports |
| `Max_Power_Budget_W` * | Total PoE budget in watts |
| `Max_Watts_Per_Port` | Per-port limit. If blank, the standard's limit is used |
| `Supported_PoE_Standard` | `802.3af`, `802.3at` / `PoE+`, `802.3bt Type 3`, `802.3bt Type 4`. If blank, 802.3at is assumed |
| `Location`, `Rack`, `VLAN` | Optional, used to group devices with their nearest switch |
| `Port_Label_Prefix` | Optional, e.g. `POE-` gives port labels like `POE-3` |
| `First_Port_ID` | Optional ID of PoE port 1 (e.g. `4` if ports 1–3 are uplinks), used for the `Port_ID` column |
| `Used_Ports` | Optional number of ports already in use (they're skipped) |

### PD list (`samples/pd_list.csv`)

```csv
PD_ID,Device_Type,Location,Rack,Required_Power_W,Required_PoE_Standard,Fixed_PSE_ID,Fixed_Port
AP-GF-01,Wi-Fi 6 access point,Ground Floor,IDF-GF,18,802.3at,SW-IDF-GF,1
CAM-GF-01,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
PTZ-GF-01,PTZ camera,Ground Floor,IDF-GF,45,802.3bt Type 3,,
DISP-B-01,PoE-powered display,Basement,MDF,71,802.3bt Type 4,,
```

| Column | Meaning |
|---|---|
| `PD_ID` * | Device name or ID |
| `Required_Power_W` * | Maximum draw in watts. If blank, the standard's PD maximum is used (12.95 / 25.5 / 51 / 71.3 W) |
| `Required_PoE_Standard` | As above. Also accepts `PoE`, `PoE+`, `PoE++`, `Class 0–8`, `Type 1–4`. If blank, it's worked out from the watts |
| `Device_Type`, `Location`, `Rack`, `VLAN` | Optional |
| `Fixed_PSE_ID`, `Fixed_Port` | Optional. Pins a device to a switch (and port), for example one that's already patched |

### D-Tools SI exports

A D-Tools **PoE Associations** export (from Project Editor › Tools › PoE), saved as **CSV UTF-8**, can be dropped into either box. That one file holds both lists:

- The PSE rows supply the switches.
- The PD rows supply the devices.
- Devices that already have a PSE Terminal stay on that switch and port.
- The terminal naming (`POE-n – PoE+`) and Port ID offset are learned from those existing associations and applied to every switch of the same model.

D-Tools can't import associations, so use the downloaded assignments CSV as your checklist for **Associate** in D-Tools.

---

## Publish on GitHub Pages

### Option A: terminal (Git installed)

```bash
# 1. Put the files in a folder
mkdir poe-port-assigner && cd poe-port-assigner
#    copy index.html, style.css, app.js, README.md and the samples/ folder into it

# 2. Create the repository locally
git init
git add .
git commit -m "PoE Port Assigner"
git branch -M main

# 3a. With the GitHub CLI (creates the repo and pushes in one step)
gh repo create poe-port-assigner --public --source=. --push

# 3b. Or without the CLI: create an empty repo named poe-port-assigner on github.com
#     (no README, no .gitignore), then:
git remote add origin https://github.com/YOUR-USERNAME/poe-port-assigner.git
git push -u origin main
```

Then turn on Pages, either in the browser:

> Repository › **Settings** › **Pages** › *Build and deployment* › Source: **Deploy from a branch** › Branch: **main**, folder **/(root)** › **Save**

or with the CLI:

```bash
gh api -X POST repos/YOUR-USERNAME/poe-port-assigner/pages -f "source[branch]=main" -f "source[path]=/"
```

After a minute or two the tool is live at:

```
https://YOUR-USERNAME.github.io/poe-port-assigner/
```

### Option B: GitHub website only

1. On github.com, click **New repository**. Name it `poe-port-assigner`, make it **Public**, and click **Create repository**.
2. Click **uploading an existing file**. Drag in `index.html`, `style.css`, `app.js`, `README.md` and the `samples` folder, then click **Commit changes**.
3. Go to **Settings › Pages**, set Source to **Deploy from a branch** and Branch to **main** with folder **/(root)**, then click **Save**.
4. Wait about a minute, then open `https://YOUR-USERNAME.github.io/poe-port-assigner/`.

> Pages on a **private** repository needs a paid GitHub plan (Pro, Team or Enterprise). On a free plan, the repository must be public. Your CSV data is never uploaded either way; only the tool's code is public.

### Updating

Edit the files and push again (`git add . && git commit -m "update" && git push`). Pages redeploys automatically.

---

## Running fully offline

1. Download `papaparse.min.js` (version 5.4.1) from https://cdn.jsdelivr.net/npm/papaparse@5.4.1/papaparse.min.js into the same folder.
2. In `index.html`, change the script line to `<script src="papaparse.min.js"></script>`.

The tool then works from GitHub Pages or by opening `index.html` directly from disk, with no network access at all.

## Files

```
index.html     page structure
style.css      styles (light and dark mode, phone layout)
app.js         CSV parsing, assignment engine, dashboard, exports
samples/       pse_list.csv and pd_list.csv templates (the same data as "Load sample CSVs")
```

To support other header names, add them to the `alias` lists in `FIELDS` near the top of `app.js`, written in lowercase without spaces or punctuation.
