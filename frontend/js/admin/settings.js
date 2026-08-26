/* =========================================================
   LIKSHORA — Admin Portal Settings Controller
   Admin profile, password change, preferences & active sessions via REST API
   ========================================================= */

(function() {
  const ADMIN_SETTINGS_KEY = "rv_admin_settings";

  const DEFAULT_ACCOUNT = {
    name: "System Administrator",
    adminId: "ADM_001",
    email: "admin@LIKSHORA.com",
    phone: "9876543210"
  };

  const DEFAULT_SETTINGS = {
    currency: "INR (₹)",
    taxRate: 5,
    stockThreshold: 4,
    orderNotifications: true,
    lowStockNotifications: true
  };

  let account = DEFAULT_ACCOUNT;
  let settings = window.StorageUtils ? window.StorageUtils.readJSON(ADMIN_SETTINGS_KEY, DEFAULT_SETTINGS) : DEFAULT_SETTINGS;

  async function loadAdminProfileFromAPI() {
    if (window.AdminAPI && window.AdminAPI.getAdminProfile) {
      try {
        const res = await window.AdminAPI.getAdminProfile();
        if (res.success && res.data) {
          account = {
            id: res.data.id,
            name: res.data.name || "System Administrator",
            adminId: `ADM_${res.data.id || "001"}`,
            email: res.data.email || "admin@LIKSHORA.com",
            phone: res.data.phone || ""
          };
          populateSettingsFields();
          return;
        }
      } catch (err) {
        console.warn("Could not fetch admin profile from API:", err);
      }
    }
    populateSettingsFields();
  }

  function populateSettingsFields() {
    const nameInput = document.getElementById("settingAdminName");
    const idInput = document.getElementById("settingAdminId");
    const emailInput = document.getElementById("settingAdminEmail");
    const phoneInput = document.getElementById("settingAdminPhone");
    const currencySelect = document.getElementById("settingCurrency");
    const taxInput = document.getElementById("settingTaxRate");
    const thresholdInput = document.getElementById("settingStockThreshold");
    const orderNotifToggle = document.getElementById("settingOrderNotif");
    const stockNotifToggle = document.getElementById("settingStockNotif");

    if (nameInput) nameInput.value = account.name || "";
    if (idInput) idInput.value = account.adminId || "";
    if (emailInput) emailInput.value = account.email || "";
    if (phoneInput) phoneInput.value = account.phone || "";
    if (currencySelect) currencySelect.value = settings.currency || "INR (₹)";
    if (taxInput) taxInput.value = settings.taxRate || 5;
    if (thresholdInput) thresholdInput.value = settings.stockThreshold || 4;
    if (orderNotifToggle) orderNotifToggle.checked = settings.orderNotifications !== false;
    if (stockNotifToggle) stockNotifToggle.checked = settings.lowStockNotifications !== false;
  }

  function initProfileForm() {
    const profileForm = document.getElementById("adminProfileSettingsForm");
    if (!profileForm) return;

    profileForm.addEventListener("submit", async function(e) {
      e.preventDefault();

      const name = document.getElementById("settingAdminName").value.trim();
      const email = document.getElementById("settingAdminEmail").value.trim();
      const phone = document.getElementById("settingAdminPhone").value.trim();

      if (!name || !email) {
        if (window.Toast) window.Toast.show("Name and Email are required.");
        return;
      }

      if (window.AdminAPI && window.AdminAPI.updateAdminProfile) {
        try {
          const res = await window.AdminAPI.updateAdminProfile({ name, email, phone });
          if (res.success) {
            account.name = name;
            account.email = email;
            account.phone = phone;

            // Also update session user if stored in rv_admin_session
            const session = window.StorageUtils ? window.StorageUtils.readJSON("rv_admin_session", null) : null;
            if (session) {
              session.name = name;
              session.email = email;
              window.StorageUtils.writeJSON("rv_admin_session", session);
            }

            if (window.Toast) window.Toast.show(res.message || "Admin profile updated successfully!");
            return;
          } else {
            if (window.Toast) window.Toast.show(res.message || "Failed to update profile.");
            return;
          }
        } catch (err) {
          console.error("Profile update error:", err);
          if (window.Toast) window.Toast.show("Failed to update profile.");
          return;
        }
      }

      account.name = name;
      account.email = email;
      account.phone = phone;
      if (window.Toast) window.Toast.show("Admin profile updated successfully!");
    });
  }

  function initPasswordForm() {
    const passwordForm = document.getElementById("adminPasswordSettingsForm");
    if (!passwordForm) return;

    passwordForm.addEventListener("submit", async function(e) {
      e.preventDefault();

      const currentPwd = document.getElementById("settingCurrentPassword").value;
      const newPwd = document.getElementById("settingNewPassword").value;
      const confirmPwd = document.getElementById("settingConfirmPassword").value;

      if (!currentPwd || !newPwd) {
        if (window.Toast) window.Toast.show("Please enter current and new password.");
        return;
      }

      if (newPwd.length < 6) {
        if (window.Toast) window.Toast.show("New password must be at least 6 characters long.");
        return;
      }

      if (newPwd !== confirmPwd) {
        if (window.Toast) window.Toast.show("New passwords do not match.");
        return;
      }

      if (window.AdminAPI && window.AdminAPI.updateAdminPassword) {
        try {
          const res = await window.AdminAPI.updateAdminPassword({
            current_password: currentPwd,
            new_password: newPwd
          });
          if (res.success) {
            document.getElementById("settingCurrentPassword").value = "";
            document.getElementById("settingNewPassword").value = "";
            document.getElementById("settingConfirmPassword").value = "";
            if (window.Toast) window.Toast.show(res.message || "Password changed successfully!");
            return;
          } else {
            if (window.Toast) window.Toast.show(res.message || "Failed to change password.");
            return;
          }
        } catch (err) {
          console.error("Password update error:", err);
          if (window.Toast) window.Toast.show("Failed to change password.");
          return;
        }
      }

      document.getElementById("settingCurrentPassword").value = "";
      document.getElementById("settingNewPassword").value = "";
      document.getElementById("settingConfirmPassword").value = "";
      if (window.Toast) window.Toast.show("Password changed successfully!");
    });
  }

  function initPreferencesForm() {
    const prefForm = document.getElementById("adminPreferencesForm");
    if (!prefForm) return;

    prefForm.addEventListener("submit", function(e) {
      e.preventDefault();

      settings.currency = document.getElementById("settingCurrency").value;
      settings.taxRate = parseFloat(document.getElementById("settingTaxRate").value);
      settings.stockThreshold = parseInt(document.getElementById("settingStockThreshold").value, 10);
      settings.orderNotifications = document.getElementById("settingOrderNotif").checked;
      settings.lowStockNotifications = document.getElementById("settingStockNotif").checked;

      if (window.StorageUtils) {
        window.StorageUtils.writeJSON(ADMIN_SETTINGS_KEY, settings);
      }

      if (window.Toast) window.Toast.show("Portal preferences saved!");
    });
  }

  document.addEventListener("DOMContentLoaded", function() {
    loadAdminProfileFromAPI();
    initProfileForm();
    initPasswordForm();
    initPreferencesForm();
  });
})();
