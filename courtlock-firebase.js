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
  arrayUnion,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

// Keep your real Firebase keys here
const firebaseConfig = {
  apiKey: "AIzaSyD6azKMZJD6naBUbAcdtF-nYFgeUeoWhEY",
  authDomain: "courtlock-2490b.firebaseapp.com",
  projectId: "courtlock-2490b",
  storageBucket: "courtlock-2490b.firebasestorage.app",
  messagingSenderId: "956982717386",
  appId: "1:956982717386:web:42814e471b827209a67d33"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

function toAuthEmail(phone, email) {
  const cleanEmail = (email || "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@")) return cleanEmail;
  const digits = (phone || "").replace(/[^\d]/g, "");
  return `${digits}@courtlock.app`;
}

// 1. LIVE PLAYER RADAR: Connects every registered user onto the main home page
onSnapshot(collection(db, "players"), (snapshot) => {
  const livePlayers = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    if (data && data.fullName) {
      livePlayers.push({
        id: docSnap.id,
        ...data,
        name: data.fullName,
        friends: Array.isArray(data.friends) ? data.friends : []
      });
    }
  });

  if (window.state) {
    window.state.radarPlayers = livePlayers;
    const countEl = document.getElementById("radarCount");
    if (countEl) countEl.textContent = String(livePlayers.length);
    window.renderPlayers?.();
    window.populatePartners?.();
    window.renderFriendsList?.();
  }
});

// 2. AUTH & REAL-TIME SYNC (Profile, Friends, Match Requests, Bookings)
onAuthStateChanged(auth, (fbUser) => {
  if (!fbUser || !window.state) return;

  // Sync current user's profile & friends list
  onSnapshot(doc(db, "players", fbUser.uid), (docSnap) => {
    if (!docSnap.exists()) return;
    const profile = docSnap.data();
    window.state.authMode = "authenticated";
    window.state.user = {
      id: fbUser.uid,
      ...profile,
      friends: Array.isArray(profile.friends) ? profile.friends : []
    };
    window.state.friends = window.state.user.friends;
    document.getElementById("entryGate")?.classList.add("hidden");
    document.getElementById("watchOnlyBanner")?.classList.remove("visible");
    window.updateHeaderAccountUI?.();
    window.updateProZoneUI?.();
    window.renderPlayers?.();
    window.renderFriendsList?.();
  });

  // Sync incoming & outgoing Match Challenges + Friend Requests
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

  // Sync Court Bookings
  onSnapshot(collection(db, "bookings"), (snap) => {
    const myBookings = [];
    snap.forEach((d) => {
      const b = { id: d.id, ...d.data() };
      if (b.userId === fbUser.uid || b.opponentId === fbUser.uid) myBookings.push(b);
    });
    window.state.bookings = myBookings;
    window.renderBookings?.();
  });
});

// 3. REGISTER NEW PLAYER (Appears immediately on everyone's Home Page Radar)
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
      friends: [],
      styles: ["Active Player", area],
      pass: "FREE",
      createdAt: serverTimestamp()
    });

    document.getElementById("registerForm")?.reset();
    document.getElementById("entryGate")?.classList.add("hidden");
    window.showToast?.(`Welcome ${firstName}! You are now live on the main radar.`);
  } catch (err) {
    window.showToast?.(`Registration error: ${err.message}`);
  }
};

// 4. SIGN IN / SIGN OUT
window.handleSignIn = async function (e) {
  e.preventDefault();
  window.clearSigninError?.();
  try {
    const identifier = document.getElementById("loginIdentifier").value.trim();
    const password = document.getElementById("loginPassword").value;
    await signInWithEmailAndPassword(auth, toAuthEmail(identifier, identifier), password);
    document.getElementById("signinForm")?.reset();
    document.getElementById("entryGate")?.classList.add("hidden");
    window.showToast?.("Signed in!");
  } catch (err) {
    window.setSigninError?.(`Sign-in failed: ${err.message}`);
  }
};

window.signOutAccount = async function () {
  await signOut(auth);
  window.state.authMode = "watch_only";
  window.updateHeaderAccountUI?.();
  window.openEntryGate?.();
};

// 5. ADD FRIEND (Connects two players mutually in Firestore)
window.sendFriendRequest = async function (targetPlayerId) {
  const user = window.state?.user;
  const target = (window.state?.radarPlayers || []).find((p) => p.id === targetPlayerId);
  if (!user?.id || !target) return;

  if ((user.friends || []).includes(target.id)) {
    window.showToast?.(`You are already friends with ${target.name}.`);
    return;
  }

  // Add each other as friends directly and send a notification request
  await updateDoc(doc(db, "players", user.id), { friends: arrayUnion(target.id) });
  await updateDoc(doc(db, "players", target.id), { friends: arrayUnion(user.id) });
  window.showToast?.(`${target.name} added to your Friends list!`);
};

// 6. CHALLENGE PLAYER TO A MATCH & ACCEPT CHALLENGE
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
    note: document.getElementById("reqNote").value.trim() || "Let's play!",
    status: "PENDING",
    createdAt: serverTimestamp()
  });

  window.closeRequestModal?.();
  window.showToast?.(`Match challenge sent to ${target.name}!`);
};

window.acceptRequest = async function (reqId) {
  const req = (window.state?.incomingRequests || []).find((r) => r.id === reqId);
  const user = window.state?.user;
  if (!req || !user?.id) return;

  await updateDoc(doc(db, "matchRequests", reqId), { status: "ACCEPTED" });
  // Automatically connect both opponents as friends when a match is accepted
  await updateDoc(doc(db, "players", user.id), { friends: arrayUnion(req.fromId) });
  await updateDoc(doc(db, "players", req.fromId), { friends: arrayUnion(user.id) });

  // Create a shared match booking on both players' schedules
  await addDoc(collection(db, "bookings"), {
    userId: user.id,
    opponentId: req.fromId,
    opponentName: req.fromName,
    hostName: user.fullName,
    format: req.format || "Singles Match",
    time: req.time || "Upcoming Match",
    status: "CONFIRMED",
    createdAt: serverTimestamp()
  });

  window.showToast?.(`Match accepted with ${req.fromName}!`);
};

window.declineRequest = async function (reqId) {
  await updateDoc(doc(db, "matchRequests", reqId), { status: "DECLINED" });
  window.showToast?.("Challenge declined.");
};

window.cancelOutgoingRequest = async function (reqId) {
  await deleteDoc(doc(db, "matchRequests", reqId));
  window.showToast?.("Challenge cancelled.");
};
