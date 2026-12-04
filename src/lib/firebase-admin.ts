import admin from 'firebase-admin';

const firebaseAdmin = (admin as any).default ?? admin;

if (!firebaseAdmin.apps.length) {
  firebaseAdmin.initializeApp();
}

export { firebaseAdmin as admin };
