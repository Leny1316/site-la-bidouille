(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const dialog = byId("compte");
  const form = byId("fiche");
  const status = byId("etat");
  const storageKey = "lb-os-profil-v4";
  const config = window.LB_AUTH;
  let client, account;
  let pending = Promise.resolve();
  let local = {};
  try { local = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  let profile = local;

  function persist() {
    if (!account) {
      try { localStorage.setItem(storageKey, JSON.stringify(local)); }
      catch { byId("profil").title = "Enregistrement limité à cette visite"; }
      return;
    }
    const snapshot = structuredClone(profile);
    const owner = account.id;
    pending = pending.then(async () => {
      if (account?.id !== owner) return;
      const result = await client.auth.updateUser({data:{bidouille:snapshot}});
      if (result.error) throw result.error;
      status.textContent = "Profil synchronisé.";
    }).catch(() => {
      status.textContent = "Synchronisation impossible. Réessaie en enregistrant ton profil.";
      byId("profil").title = status.textContent;
    });
  }

  function refresh() {
    byId("profil").textContent = profile.prenom || "Profil";
    form.elements.prenom.value = profile.prenom || "";
    form.elements.nom.value = profile.nom || "";
    byId("titre-profil").textContent = profile.seen ? "Mon profil" : "Bienvenue à l’atelier !";
    byId("aide").textContent = account ? "Connecté avec " + account.email :
      "Les noms sont facultatifs. Tes préférences et tes coches sont enregistrées dans ce navigateur.";
    form.querySelector(".principal").textContent = account ? "Synchroniser mon profil" : "Enregistrer sur cet appareil";
    byId("invite").hidden = !!account || !!profile.seen;
    byId("sortir").hidden = !account;
    byId("cloud").hidden = !client || !!account;
    renderMarks();
  }

  function enter(save) {
    if (save) {
      profile.prenom = form.elements.prenom.value.trim();
      profile.nom = form.elements.nom.value.trim();
    }
    profile.seen = true;
    persist();
    refresh();
    dialog.close();
    window.LABidouilleAudio.play("start");
  }
  form.addEventListener("submit", event => { event.preventDefault(); enter(true); });
  form.noValidate = true;
  byId("invite").onclick = () => enter(false);
  byId("fermer").onclick = () => profile.seen ? dialog.close() : enter(false);
  dialog.oncancel = event => {
    if (!profile.seen) { event.preventDefault(); enter(false); }
  };
  byId("profil").onclick = () => { refresh(); dialog.showModal(); };

  function renderMarks() {
    document.querySelectorAll("[data-file]").forEach(row => {
      const link = row.querySelector("a");
      if (!link) return;
      const [title, version] = JSON.parse(row.dataset.file);
      const key = JSON.stringify([title, version]);
      let input = row.querySelector("input");
      if (!input) {
        const label = document.createElement("label");
        input = document.createElement("input");
        input.type = "checkbox";
        label.append(input, " Déjà téléchargé");
        row.append(label);
        input.onchange = () => {
          const marks = new Set(profile.downloads || []);
          if (input.checked) marks.add(key);
          else marks.delete(key);
          profile.downloads = [...marks];
          persist();
          renderMarks();
        };
        link.addEventListener("click", () => {
          if (!input.checked) input.click();
        });
        label.title = "Coché à l’ouverture du lien. Décoche si le téléchargement a échoué.";
      }
      input.checked = (profile.downloads || []).includes(key);
    });
  }
  new MutationObserver(renderMarks).observe(byId("lb-window-layer"), {childList:true,subtree:true});

  async function connect() {
    if (location.protocol !== "https:") {
      status.textContent = "La connexion en ligne est disponible sur le site publié en HTTPS.";
      return;
    }
    const {createClient} = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    client = createClient(config.url,config.publishableKey);
    const redirectTo = "https://leny1316.github.io/site-la-bidouille/";
    byId("google").hidden = true;
    fetch(config.url + "/auth/v1/settings", {headers: {apikey: config.publishableKey}})
      .then(response => response.ok ? response.json() : null)
      .then(settings => { byId("google").hidden = !settings?.external?.google; })
      .catch(() => { byId("google").hidden = true; });
    client.auth.onAuthStateChange((event,session) => {
      if (event === "USER_UPDATED" || event === "TOKEN_REFRESHED") return;
      account = session?.user;
      profile = account ? structuredClone(account.user_metadata.bidouille || {seen:true}) : local;
      refresh();
      if (account && dialog.open) dialog.close();
    });
    byId("google").onclick = async () => {
      const {error} = await client.auth.signInWithOAuth({provider:"google",options:{redirectTo}});
      if (error) status.textContent = "Connexion Google indisponible.";
    };
    byId("mail").onclick = async () => {
      const email = byId("courriel");
      if (!email.value || !email.reportValidity()) { email.focus(); return; }
      const {error} = await client.auth.signInWithOtp({email:email.value.trim(),options:{emailRedirectTo:redirectTo}});
      status.textContent = error ? "Envoi impossible. Vérifie ton adresse et réessaie." : "Ouvre le lien reçu par e-mail pour te connecter.";
    };
    byId("sortir").onclick = async () => {
      await pending;
      const {error} = await client.auth.signOut({scope:"local"});
      status.textContent = error ? "Déconnexion impossible." : "Session fermée.";
    };
    refresh();
  }

  refresh();
  connect().catch(() => { status.textContent = "Connexion indisponible. Le mode local reste accessible."; });
  const boot = byId("lb-boot");
  const observer = new MutationObserver(() => {
    if (!boot.hidden) return;
    observer.disconnect();
    if (!profile.seen) dialog.showModal();
  });
  observer.observe(boot,{attributes:true,attributeFilter:["hidden"]});
})();
