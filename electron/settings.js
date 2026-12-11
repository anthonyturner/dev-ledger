// Settings page logic. Runs sandboxed; talks to the app only through window.devLedger (settings-preload).
(async () => {
  const $ = (id) => document.getElementById(id);
  const view = await window.devLedger.view();
  let caCertPath = view.caCertPath;
  $("current").textContent = view.current;
  $("local-path").textContent = view.localPath;
  const radios = [...document.querySelectorAll("input[name=where]")];
  const sync = () => {
    const remote = radios.find((r) => r.checked)?.value === "remote";
    $("remote").disabled = !remote;
    $("remote").style.opacity = remote ? "1" : "0.5";
    $("ca").textContent = caCertPath || "None";
    $("keep-hint").style.display = view.usingLocal ? "none" : "";
  };
  radios.find((r) => r.value === (view.usingLocal ? "local" : "remote")).checked = true;
  radios.forEach((r) => r.addEventListener("change", sync));
  $("show").addEventListener("change", () => { $("url").type = $("show").checked ? "text" : "password"; });
  $("choose-ca").addEventListener("click", async () => { caCertPath = (await window.devLedger.chooseCaCert()) ?? caCertPath; sync(); });
  $("clear-ca").addEventListener("click", () => { caCertPath = null; sync(); });
  $("cancel").addEventListener("click", () => window.devLedger.close());
  $("save").addEventListener("click", async () => {
    $("error").textContent = "";
    const remote = radios.find((r) => r.checked).value === "remote";
    const typed = $("url").value.trim();
    if (remote && !typed && view.usingLocal) { $("error").textContent = "Paste the connection string first."; return; }
    $("save").disabled = true;
    $("save").textContent = "Connecting…";
    const result = await window.devLedger.save({
      databaseUrl: remote ? typed || null : null,
      keepCurrentUrl: remote && !typed,
      caCertPath: remote ? caCertPath : null,
    });
    if (!result.ok) {
      $("error").textContent = result.error;
      $("save").disabled = false;
      $("save").textContent = "Save and restart";
    }
  });
  sync();
})();
