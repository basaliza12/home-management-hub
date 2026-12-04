import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const auth = admin.auth();

interface SendInvitationData {
  email: string;
  displayName: string;
  memberNumber?: string;
  role?: string;
  membershipType?: string;
  phone?: string;
}

export const sendMemberInvitation = functions.https.onCall(async (data: SendInvitationData, context: any) => {
  // 1. Verify Authentication
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'Request must be authenticated with a Firebase ID token.'
    );
  }

  // 2. Verify Admin Custom Claim
  if (context.auth.token.admin !== true) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Only authenticated administrators with admin custom claims can invite members.'
    );
  }

  const email = (data.email || '').trim().toLowerCase();
  const displayName = (data.displayName || '').trim();

  if (!email || !displayName) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Email and display name are required for member invitation.'
    );
  }

  try {
    // 3. Check if email already exists in Auth
    let userRecord;
    try {
      userRecord = await auth.getUserByEmail(email);
    } catch (e) {
      // User does not exist, create new Auth user
      userRecord = await auth.createUser({
        email,
        displayName,
        emailVerified: false,
        disabled: false,
      });
    }

    const uid = userRecord.uid;

    // 4. Generate secure action link (password reset / email link)
    const actionCodeSettings = {
      url: process.env.CONTINUE_URL || 'https://basalizahub.web.app/activate-account',
      handleCodeInApp: true,
    };

    const inviteLink = await auth.generatePasswordResetLink(email, actionCodeSettings);

    const now = admin.firestore.FieldValue.serverTimestamp();

    // 5. Create or update Firestore member document
    const memberRef = db.collection('members').doc(uid);
    const memberDoc = await memberRef.get();

    const memberData = {
      uid,
      email,
      emailLowercase: email,
      displayName,
      memberNumber: data.memberNumber || '',
      role: data.role || 'Relative',
      membershipType: data.membershipType || 'Standard',
      phone: data.phone || '',
      invitationStatus: 'SENT',
      invitedAt: now,
      invitedBy: context.auth.uid,
      invitationLastSentAt: now,
      invitationSendCount: memberDoc.exists ? admin.firestore.FieldValue.increment(1) : 1,
      activatedAt: null,
      active: true,
      createdAt: memberDoc.exists ? memberDoc.data()?.createdAt || now : now,
      updatedAt: now,
    };

    if (memberDoc.exists) {
      await memberRef.update(memberData);
    } else {
      await memberRef.set(memberData);
    }

    // 6. Record invitation transaction log
    await db.collection('invitationLogs').add({
      uid,
      email,
      invitedBy: context.auth.uid,
      status: 'SENT',
      createdAt: now,
    });

    return {
      success: true,
      uid,
      inviteLink,
      message: `Invitation successfully sent to ${email}`,
    };
  } catch (error: any) {
    console.error('Error in sendMemberInvitation:', error);
    throw new functions.https.HttpsError('internal', error.message || 'Internal error sending invitation.');
  }
});

interface RevokeInvitationData {
  uid: string;
}

export const revokeMemberInvitation = functions.https.onCall(async (data: RevokeInvitationData, context: any) => {
  if (!context.auth || context.auth.token.admin !== true) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Only administrators can revoke member invitations.'
    );
  }

  const uid = (data.uid || '').trim();
  if (!uid) {
    throw new functions.https.HttpsError('invalid-argument', 'Member UID is required.');
  }

  try {
    // Disable user in Firebase Auth
    await auth.updateUser(uid, { disabled: true });

    // Update Firestore member document status
    const memberRef = db.collection('members').doc(uid);
    await memberRef.update({
      invitationStatus: 'REVOKED',
      active: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { success: true, message: `Invitation revoked for user ${uid}` };
  } catch (error: any) {
    console.error('Error in revokeMemberInvitation:', error);
    throw new functions.https.HttpsError('internal', error.message || 'Failed to revoke invitation.');
  }
});

export const sendExternalEmail = functions.https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  res.status(403).json({
    ok: false,
    delivered: false,
    error: 'External email sending has been disabled for household members.',
  });
});
