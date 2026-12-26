// Loaded only when someone signs in or already has a session: the Cognito
// library is larger than the rest of the admin app.
import { AuthenticationDetails, CognitoUser, CognitoUserPool } from "amazon-cognito-identity-js";
import { publishingConfig } from "./publish-config";

const pool = new CognitoUserPool({ UserPoolId: publishingConfig.userPoolId, ClientId: publishingConfig.clientId });

export function signIn(email, password) {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: email, Pool: pool });
    user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
      onSuccess: resolve,
      onFailure: (error) => reject(new Error(error.message || "로그인에 실패했습니다.")),
      newPasswordRequired: () => reject(new Error("임시 비밀번호입니다. AWS 콘솔에서 영구 비밀번호를 설정한 뒤 다시 로그인하세요.")),
    });
  });
}

export function signOut() {
  pool.getCurrentUser()?.signOut();
}

export function getIdToken() {
  return new Promise((resolve, reject) => {
    const user = pool.getCurrentUser();
    if (!user) return reject(new Error("검토 및 게시 메뉴에서 먼저 로그인하세요."));
    user.getSession((error, session) => {
      if (error || !session?.isValid()) return reject(new Error("로그인 세션이 만료되었습니다. 다시 로그인하세요."));
      resolve(session.getIdToken().getJwtToken());
    });
  });
}
