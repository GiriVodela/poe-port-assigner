# PoE Port Assigner

A static web tool that assigns PoE **Powered Devices (PDs)** to ports on **Power Sourcing Equipment (PSE / PoE switches)** from **one D-Tools export**. Drop in an Excel (`.xlsx`, `.xls`) or CSV file that lists switches and devices in one table. The tool:

- splits the rows into PSEs and PDs,
- places every device it can,
- explains any device it can't place,
- gives you the port schedule as Excel or CSV.

Everything runs in your browser. There's no backend, and your file never leaves your computer. The only external file is the SheetJS spreadsheet library, loaded from the SheetJS CDN; to bundle it instead, see [Running fully offline](#running-fully-offline).

Live: https://girivodela.github.io/poe-port-assigner/

---

## Input: one D-Tools list

Export the **PoE Associations** sheet from D-Tools SI (Project Editor › Tools › PoE) and drop the file on the page. The file can be:

- **`.xlsx` or `.xls`.** If the workbook has several sheets, the active sheet is used. If the active sheet doesn't look like a PoE list, the tool picks the sheet that does. A **Sheet** dropdown lets you choose another sheet.
- **`.csv`**, for example the same sheet saved as *CSV UTF-8*.

Title rows above the header are skipped automatically, because the header row is detected.

### How rows are split

| Row becomes | When |
|---|---|
| **PSE** (switch) | The role column (D-Tools `Type`) says `PSE`. Without a role column: the row has a **Power Budget** above 0. |
| **PD** (device) | The role column says `PD`. Without a role column: the row has **Watts** above 0. |
| skipped | Neither of the above. The number of skipped rows is shown in the summary. |

After upload you see a line such as *"Detected 3 PSE switches and 23 PD devices · 1 already associated in D-Tools (kept)"*. Under **Column mapping** you can change which column feeds each field if a header wasn't recognised.

### Columns recognised

Headers are matched ignoring case, spaces and punctuation. The D-Tools names are listed first.

| Field | D-Tools header | Other accepted names |
|---|---|---|
| PoE role | `Type` (PSE / PD) | PoE Type, Role |
| ID | `Component ID` | Device ID, Item ID, Tag, ID |
| Name / model | `Name` | Model, Device Type, Description |
| Location | `Location` | Room, Area, Site |
| Rack / IDF, VLAN | — | Rack, IDF, MDF, Closet; VLAN |
| System | `System` | |
| PSE power budget | `Power Budget` | Max Power Budget W, PoE Budget |
| PSE PoE ports | `Available Ports` | Total PoE Ports, PoE Ports, Port Count |
| PSE max W per port | — | Max Watts Per Port |
| PSE PoE standard | — | Supported PoE Standard |
| PD watts | `Watts` | Required Power W, Power, Wattage |
| PD class / standard | `Min. PoE Class` | Required PoE Standard, PoE Class |
| Existing association | `PSE Terminal`, `Port ID` | |
| Fixed PSE / port | — | Fixed PSE ID, Fixed Port |

**What the tool infers from a D-Tools export:**

- **Ports.** `Available Ports` counts *free* ports, so the tool adds back the PDs already associated to get each switch's total.
- **Existing associations.** A PD with a `PSE Terminal` belongs to the PSE row above it and keeps that port.
- **Terminal names, Port IDs and PoE standard.** These are learned from the existing associations (for example `POE-1 – PoE+` and Port ID 4), and then applied to every switch of the same model. Associate one PD per switch model in D-Tools before exporting to give the tool these details. Without them, port labels are plain numbers, Port IDs are left blank, and the standard is assumed to be 802.3at (PoE+). The page says so in the notes.

---

## Rules

1. **Standard match.** A PD goes only on a PSE whose PoE standard is the same as or higher than the PD's (af → at → bt Type 3 → bt Type 4).
2. **Per-port power.** The PD's watts must not exceed the PSE's max W per port (15.4 / 30 / 60 / 90 W by standard if that column is missing).
3. **Port count.** Automatic assignment never exceeds a PSE's PoE ports.
4. **Power budget.** Automatic assignment never takes a PSE over its budget, or over the **safety limit** (80% by default) when that's on.
   - *Budget by → Device power* uses each PD's watts.
   - *Budget by → Class allocation* reserves full class power (15.4 / 30 / 60 / 90 W), which is how many switches allocate power without LLDP.
5. **Location priority.** With *Prefer same rack / location / VLAN* on, each PD goes to the compatible PSE that matches it best: same Rack/IDF first, then same Location, then same VLAN, then the same first part of the location path.
6. **Order of placement:**
   1. Existing D-Tools associations.
   2. Fixed rows and manual overrides.
   3. Everything else, hardest first (highest standard, then highest power), grouped by location.

   *Pack* fills switches in list order. *Balance* spreads the load evenly across switches.
7. **Unassigned devices are explained:** standard mismatch, per-port power, no free ports, or insufficient budget (with the largest headroom left).

Changing a switch in the table's dropdown overrides the automatic choice. Budgets recalculate at once, and overrides survive re-runs and rule changes. An override that breaks a rule is flagged **Warning** with the reason.

## Outputs

| Button | Contents |
|---|---|
| **Download Excel (.xlsx)** | Four sheets: **Assignments**, **Unassigned** (if any), **Switch summary**, and **D-Tools layout**. The last is your list re-ordered the way D-Tools shows it: each PSE with updated Port Utilization, Class Utilization and Available Ports, followed by its PDs with **PSE Terminal** and **Port ID** filled in. Use it as the checklist when you click **Associate** in D-Tools. |
| Assignments CSV | PD_ID, Device_Type, PD_Location, PD_Rack, System, Required_PoE_Standard, Required_Power_W, Assigned_PSE_ID, Assigned_Port_Number, Port_Label, Port_ID, Power_Consumed_W, Remaining_PSE_Budget_W, Status, Notes |
| Unassigned CSV | PD_ID, Device_Type, Location, Rack, Required_Power_W, Required_PoE_Standard, Reason |
| Switch summary CSV | PSE_ID, Name, Location, Supported_PoE_Standard, Max_Watts_Per_Port, Max_Power_Budget_W, Safety_Limit_W, Load_W, Utilization_Pct, Remaining_W, Ports_Used, Total_PoE_Ports |

D-Tools has no import for PoE associations, so the final step is still **Associate** in D-Tools, following the D-Tools layout sheet.

---

## Sample

`samples/poe_list_sample.csv` (also loaded by **Load sample list**) uses the D-Tools layout, with a few extra optional columns:

```csv
Type,Component ID,Name,Location,Rack,Power Budget,Available Ports,Max Watts Per Port,Supported PoE Standard,Watts,Min. PoE Class,PSE Terminal,Port ID
PD,AP-GF-02,Ubiquiti : U6-Pro access point,Ground Floor,IDF-GF,,,,,18,PoE+,,
PD,CAM-GF-01,Uniview : 4 MP bullet camera,Ground Floor,IDF-GF,,,,,6.5,PoE,,
PD,PTZ-GF-01,Uniview : PTZ camera,Ground Floor,IDF-GF,,,,,45,PoE++ Type 3,,
PSE,SW-MDF-01,Netgear : 24-port PoE+ switch,Basement,MDF,370,24,30,802.3at,,,,
PSE,SW-IDF-GF,Netgear : 16-port PoE+ switch,Ground Floor,IDF-GF,240,15,30,802.3at,,,,
PD,AP-GF-01,Ubiquiti : U6-Pro access point,Ground Floor,IDF-GF,,,,,18,PoE+,POE-1 - PoE+,1
```

In that last row, AP-GF-01 is already associated with SW-IDF-GF on POE-1. That's why SW-IDF-GF shows 15 available ports out of 16.

---

## Updating the GitHub Pages site

The site is served from `main` / root of `girivodela/poe-port-assigner`.

### On github.com

1. Open the repository and click **Add file › Upload files**.
2. Drag in `index.html`, `style.css`, `app.js` and `README.md`, then click **Commit changes**. Files with the same name are replaced.
3. Open the `samples` folder, upload `poe_list_sample.csv`, and delete the old `pse_list.csv` and `pd_list.csv` (open each file, then use **⋯ › Delete file**).
4. Pages redeploys in about a minute.

### With Git

```bash
git clone https://github.com/girivodela/poe-port-assigner.git
cd poe-port-assigner
# copy the new index.html, style.css, app.js, README.md and samples/poe_list_sample.csv in
git rm samples/pse_list.csv samples/pd_list.csv
git add .
git commit -m "Single D-Tools Excel/CSV upload with auto PSE/PD split and Excel export"
git push
```

---

## Running fully offline

1. Download `xlsx.full.min.js` from https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js into the same folder.
2. In `index.html`, change the script line to `<script src="xlsx.full.min.js"></script>`.

## Files

```
index.html                   page structure
style.css                    styles (light and dark mode, phone layout)
app.js                       file reading, PSE/PD split, assignment engine, dashboard, exports
samples/poe_list_sample.csv  sample D-Tools-style list (the same data as "Load sample list")
```

To support other header names, add them to the `alias` lists in `FIELDS` near the top of `app.js`, written in lowercase without spaces or punctuation.
