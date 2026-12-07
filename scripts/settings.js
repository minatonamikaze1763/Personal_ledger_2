const settings = {
  monthlyBudget: {
    value: 0,
    type: "number",
    label: "Monthly budget",
    desc: "Enter monthly budget for preferred ledgers (works if the value is greater than 0)"
  },
  budgetPreferredLedgers: {
    value: "",
    type: "multiselect",
    options: [],
    selected: [],
    label: "Preferred ledgers",
    desc: "Select Monthly budget preferred ledgers."
  },
  // Display & Charts
  defaultFilter: {
    value: "thisMonth",
    type: "select",
    options: [
      "custom",
      "today",
      "yesterday",
      "thisWeek",
      "prevWeek",
      "thisMonth",
      "prevMonth",
      "thisQuarter",
      "prevQuarter",
      "thisHalfYear",
      "prevHalfYear",
      "thisFY",
      "prevFY",
      "thisCY",
      "prevCY",
      "tillDate"
    ],
    label: "Default Filter",
    desc: "Default filter applied."
  },
  currencySymbol: {
    value: "₹",
    type: "select",
    options: [
      "$", "€", "£", "₹", "¥", "₩", "₽", "₺", "R$", "₱",
      "฿", "₦", "₫", "₴", "₡", "₲", "₵", "₸", "₪"
    ],
    label: "Currency Symbol",
    desc: "Symbol for amounts."
  },
  allowDeleteLedger: {
  value: false,
  type: "checkbox",
  label: "Allow deleting linked Ledgers",
  desc: "Allow deletion of ledgers containing linked transfers. Matching transfer records in other ledgers are also removed after confirmation."
},
  chartShowPie: {
    value: true,
    type: "checkbox",
    label: "Show Pie Chart",
    desc: "Enable or disable pie chart."
  },
  chartShowBar: {
    value: true,
    type: "checkbox",
    label: "Show Bar Chart",
    desc: "Enable or disable bar chart."
  },
  chartShowLine: {
    value: true,
    type: "checkbox",
    label: "Show Line Chart",
    desc: "Enable or disable line chart."
  },
  alertSection: {
    value: true,
    type: "checkbox",
    label: "Show Expense Plan",
    desc: "Enable or disable expense plan."
  },
  planLimit: {
    value: 500,
    type: "number",
    label: "Expense Plan limit",
    desc: "Show expense plan when the balance is below the defined amount."
  },
  // Security
};

const SETTINGS_KEY = "vaultSettings";

/* ========= LOAD SETTINGS ========= */
function loadSettings() {
  const saved = VaultCloud.storage.getItem(SETTINGS_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      for (const key in parsed) {
        if (settings[key] !== undefined) {
          if ("value" in parsed[key]) {
            settings[key].value = parsed[key].value;
          }
          if ("selected" in parsed[key]) {
            settings[key].selected = parsed[key].selected || [];
          }
        }
      }
    } catch (e) {
      console.error("Failed to parse settings from storage", e);
    }
  }
}

/* ========= SAVE SETTINGS ========= */
function saveSettings() {
  // Preserve profile and other account settings when changing ledger preferences.
  const values = JSON.parse(VaultCloud.storage.getItem(SETTINGS_KEY) || "{}");
  for (const key in settings) {
    values[key] = { value: settings[key].value };
    if (settings[key].selected) {
      values[key].selected = settings[key].selected;
    }
  }
  VaultCloud.storage.setItem(SETTINGS_KEY, JSON.stringify(values));
}

/* ========= BUILD SETTINGS FORM ========= */
function buildSettingsForm() {
  const container = document.getElementById("settingsContainer");
  container.innerHTML = "";
  
  for (const key in settings) {
    const setting = settings[key];
    
    const wrapper = document.createElement("div");
    wrapper.className = "mb-4 p-3 border rounded";
    
    const lbl = document.createElement("label");
    lbl.textContent = setting.label;
    lbl.className = "block font-semibold mb-1";
    
    let input;
    
    if (setting.type === "checkbox") {
      input = document.createElement("input");
      input.type = "checkbox";
      input.checked = setting.value;
    } else if (setting.type === "number" || setting.type === "text") {
      input = document.createElement("input");
      input.type = setting.type;
      input.value = setting.value;
      input.className = "border p-1 w-full";
    } else if (setting.type === "select") {
      input = document.createElement("select");
      input.className = "border p-1 w-full";
      setting.options.forEach(opt => {
        const option = document.createElement("option");
        option.value = opt;
        option.textContent = opt;
        if (opt === setting.value) option.selected = true;
        input.appendChild(option);
      });
    } else if (setting.type === "multiselect") {
      const multiContainer = document.createElement("div");
      multiContainer.className = "space-y-1";
      
      setting.options.forEach(opt => {
        const label = document.createElement("label");
        label.className = "flex items-center space-x-2";
        
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = opt;
        
        if (setting.selected.includes(opt)) {
          checkbox.checked = true;
        }
        
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) {
            if (!settings[key].selected.includes(opt)) {
              settings[key].selected.push(opt);
            }
          } else {
            settings[key].selected = settings[key].selected.filter(x => x !== opt);
          }
          saveSettings();
        });
        
        const span = document.createElement("span");
        span.textContent = opt;
        
        label.appendChild(span);
        label.appendChild(checkbox);
        multiContainer.appendChild(label);
      });
      
      input = multiContainer;
    }
    
    if (input) {
      input.id = key;
      input.classList.add("setting-input");
      
      if (setting.type !== "multiselect") {
        input.addEventListener("change", () => {
          if (input.type === "checkbox") {
            settings[key].value = input.checked;
          } else {
            settings[key].value = input.value;
          }
          saveSettings();
        });
      }
    }
    
    const description = document.createElement("p");
    description.textContent = setting.desc;
    description.className = "text-sm text-gray-600";
    
    wrapper.appendChild(lbl);
    if (input) wrapper.appendChild(input);
    wrapper.appendChild(description);
    container.appendChild(wrapper);
  }

}

/* ========= LEDGERS INTO MULTISELECT ========= */
function addLedgers() {
  let ledgers = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
  settings.budgetPreferredLedgers.options = ledgers.map(l => l.name || l);
}

const PROFILE_FIELDS = ["name", "phone", "designation", "email", "address"];
const ORGANIZATION_FIELDS = ["legalName", "tradeName", "entityType", "businessPhone", "businessEmail", "gstin", "pan", "registrationNumber", "registeredAddress"];

function initProfileSettings() {
  const form = document.getElementById("profileForm");
  const fields = document.getElementById("profileFields");
  const organization = document.getElementById("organizationFields");
  const status = document.getElementById("profileStatus");
  const button = document.getElementById("saveProfile");
  const notice = document.getElementById("profileTypeNotice");
  const getSaved = () => JSON.parse(VaultCloud.storage.getItem(SETTINGS_KEY) || "{}");
  let savedProfile = getSaved().profile?.value || {};
  const getType = () => form.elements.profileType.value;
  const getValue = name => form.elements.namedItem(name).value.trim();
  const say = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("profile-error", error);
  };
  function showType() {
    const isOrganization = getType() === "organization";
    organization.hidden = !isOrganization;
    organization.disabled = !isOrganization;
    document.getElementById("contactHeading").textContent = isOrganization ? "Authorized contact details" : "Personal details";
    notice.hidden = isOrganization || savedProfile.type !== "organization";
  }
  form.elements.profileType.value = savedProfile.type === "organization" ? "organization" : "individual";
  for (const name of PROFILE_FIELDS) {
    form.elements.namedItem(name).value = typeof savedProfile[name] === "string" ? savedProfile[name] : "";
  }
  for (const name of ORGANIZATION_FIELDS) {
    const value = savedProfile.organization?.[name];
    form.elements.namedItem(name).value = typeof value === "string" ? value : "";
  }
  fields.disabled = false;
  showType();
  for (const radio of form.querySelectorAll('[name="profileType"]')) radio.addEventListener("change", showType);
  form.addEventListener("input", () => say("Unsaved profile changes"));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const type = getType();
    const profile = { type };
    for (const name of PROFILE_FIELDS) profile[name] = getValue(name);
    if (type === "organization") {
      profile.organization = Object.fromEntries(ORGANIZATION_FIELDS.map(name => [name, getValue(name)]));
    }
    const required = ["name", "phone", "designation", "address"];
    if (type === "organization") required.push("legalName", "entityType", "registeredAddress");
    for (const name of required) {
      if (!getValue(name)) {
        form.elements.namedItem(name).focus();
        return say("Please fill in all required fields.", true);
      }
    }
    fields.disabled = true;
    button.disabled = true;
    say("Saving profile…");
    try {
      const values = getSaved();
      values.profile = { value: profile };
      VaultCloud.storage.setItem(SETTINGS_KEY, JSON.stringify(values));
      if (await VaultCloud.flush()) {
        savedProfile = profile;
        if (profile.type === "individual") {
          for (const name of ORGANIZATION_FIELDS) form.elements.namedItem(name).value = "";
        }
        showType();
        say("Profile saved to NDC Cloud.");
      } else {
        say("Profile has not been saved to the server. Retry saving before leaving.", true);
      }
    } catch (error) {
      say("Unable to save profile. Please try again.", true);
    } finally {
      fields.disabled = false;
      button.disabled = false;
    }
  });
}

document.addEventListener("vault-ready", () => { addLedgers(); loadSettings(); buildSettingsForm(); initProfileSettings(); });

