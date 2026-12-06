import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

// Paste your values from `firebase apps:sdkconfig WEB <APP_ID> --project courtlock-2490b`
const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY_HERE",
  authDomain: "courtlock-2490b.firebaseapp.com",
  projectId: "courtlock-2490b",
  storageBucket: "courtlock-2490b.firebasestorage.app",
  messagingSenderId: "PASTE_YOUR_MESSAGING_SENDER_ID_HERE",
  appId: "PASTE_YOUR_APP_ID_HERE"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Helper: Convert phone number to a valid Firebase Auth email if the user leaves Email blank
function toAuthEmail(phone, email) {
  const cleanEmail = (email || "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@")) return cleanEmail;
  const digits = (phone || "").replace(/[^\d]/g, "");
  return `${digits}@courtlock.app`;
}

// 1. Live Radar Listener (All registered players across all phones/browsers)
onSnapshot(collection(db, "players"), (snapshot) => {
  const livePlayers = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    if (data && data.fullName) {
      livePlayers.push({ id: docSnap.id, ...data });
    }
  });
  if (window.state) {
    window.state.radarPlayers = livePlayers;
    const countEl = document.getElementById("radarCount");
    if (countEl) countEl.textContent = String(livePlayers.length);
    if (typeof window.renderPlayers === "function") window.renderPlayers();
    if (typeof window.populatePartners === "function") window.populatePartners();
  }
});

// 2. Auth State Listener (Keeps user signed in across refreshes)
onAuthStateChanged(auth, (fbUser) => {
  if (!fbUser || !window.state) return;
  onSnapshot(doc(db, "players", fbUser.uid), (docSnap) => {
    if (!docSnap.exists()) return;
    const profile = docSnap.data();
    window.state.authMode = "authenticated";
    window.state.user = { id: fbUser.uid, ...profile };
    document.getElementById("entryGate")?.classList.add("hidden");
    document.getElementById("watchOnlyBanner")?.classList.remove("visible");
    window.updateHeaderAccountUI?.();
    window.updateProZoneUI?.();
    window.renderPlayers?.();
  });

  // Live Match Requests for the signed-in user
  onSnapshot(collection(db, "matchRequests"), (snap) => {
    const incoming = [];
    const outgoing = [];
    snap.forEach((d) => {
      const r = { id: d.id, ...d.data() };
      if (r.status !== "PENDING") return;
      if (r.toId === fbUser.uid) incoming.push(r);
      if (r.fromId === fbUser.uid) outgoing.push(r);
    });
    window.state.incomingRequests = incoming;
    window.state.outgoingRequests = outgoing;
    window.renderRequests?.();
    window.renderPlayers?.();
  });

  // Live Bookings for the signed-in user
  onSnapshot(collection(db, "bookings"), (snap) => {
    const myBookings = [];
    snap.forEach((d) => {
      const b = { id: d.id, ...d.data() };
      if (b.userId === fbUser.uid) myBookings.push(b);
    });
    window.state.bookings = myBookings;
    window.renderBookings?.();
  });
});

// 3. Override Create Account to write to Firebase Auth + Firestore `players`
window.handleCreateAccount = async function (e) {
  e.preventDefault();
  try {
    const firstName = document.getElementById("regFirstName").value.trim();
    const familyName = document.getElementById("regFamilyName").value.trim();
    const ageRaw = document.getElementById("regAge").value.trim();
    const age = ageRaw ? Number(ageRaw) : null;
    const gender = document.getElementById("regGender").value;
    const area = document.getElementById("regArea").value || "Maadi";
    const phone = document.getElementById("regPhone").value.trim();
    const email = document.getElementById("regEmail").value.trim();
    const password = document.getElementById("regPassword").value;
    const rank = document.getElementById("regRank").value.trim();
    const club = document.getElementById("regClub").value.trim();

    if (!firstName || !familyName || !phone || !password) {
      window.showToast?.("Please fill in your full name, phone number, and password.");
      return;
    }

    const authEmail = toAuthEmail(phone, email);
    const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
    const fullName = `${firstName} ${familyName}`;
    const initials = `${firstName.charAt(0)}${familyName.charAt(0)}`.toUpperCase();

    await setDoc(doc(db, "players", cred.user.uid), {
      firstName,
      familyName,
      fullName,
      name: fullName,
      initials,
      age,
      gender,
      area,
      club: club || "CourtLock Member",
      phone,
      email: authEmail,
      rank,
      utr: rank || "Open Level",
      level: "Intermediate",
      surface: "Clay & Hard",
      online: true,
      styles: ["Active Player", area],
      pass: "FREE",
      createdAt: serverTimestamp()
    });

    document.getElementById("registerForm")?.reset();
    document.getElementById("entryGate")?.classList.add("hidden");
    window.showToast?.(`Welcome ${firstName}! Your profile is now live on CourtLock.`);
  } catch (err) {
    window.showToast?.(`Registration error: ${err.message}`);
  }
};

// 4. Override Sign In to authenticate via Firebase Auth
window.handleSignIn = async function (e) {
  e.preventDefault();
  window.clearSigninError?.();
  try {
    const identifier = document.getElementById("loginIdentifier").value.trim();
    const password = document.getElementById("loginPassword").value;
    const authEmail = toAuthEmail(identifier, identifier);
    await signInWithEmailAndPassword(auth, authEmail, password);
    document.getElementById("signinForm")?.reset();
    document.getElementById("entryGate")?.classList.add("hidden");
    window.showToast?.("Signed in to CourtLock!");
  } catch (err) {
    window.setSigninError?.(`Sign-in failed: ${err.message}`);
  }
};

// 5. Override Sign Out
window.signOutAccount = async function () {
  await signOut(auth);
  window.state.authMode = "watch_only";
  window.updateHeaderAccountUI?.();
  window.openEntryGate?.();
  window.showToast?.("Signed out.");
};

// 6. Override Match Requests to sync across devices
window.submitMatchRequest = async function (e) {
  e.preventDefault();
  const target = window.state?.pendingTargetPlayer;
  const user = window.state?.user;
  if (!target || !user?.id) return;

  await addDoc(collection(db, "matchRequests"), {
    fromId: user.id,
    fromName: user.fullName,
    toId: target.id,
    toName: target.name,
    utr: user.utr || "Open Level",
    format: document.getElementById("reqFormat").value,
    time: document.getElementById("reqTime").value.trim(),
    note: document.getElementById("reqNote").value.trim() || "Ready to play.",
    status: "PENDING",
    createdAt: serverTimestamp()
  });

  window.closeRequestModal?.();
  window.showToast?.(`Match request sent to ${target.name}!`);
};

window.declineRequest = async function (reqId) {
  await updateDoc(doc(db, "matchRequests", reqId), { status: "DECLINED" });
  window.showToast?.("Request declined.");
};

window.cancelOutgoingRequest = async function (reqId) {
  await deleteDoc(doc(db, "matchRequests", reqId));
  window.showToast?.("Request cancelled.");
};
