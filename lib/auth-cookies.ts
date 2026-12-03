const cookie = { secure: process.env.NODE_ENV === "production", httpOnly: true, sameSite: "lax" as const };

export const authCookieOptions = { accessToken: cookie, refreshToken: cookie };
export const portalSessionCookie = "nomada-portal-session";
export const portalSessionMaxAge = 30 * 24 * 60 * 60;
export const portalSessionCookieOptions = { ...cookie, path: "/", maxAge: portalSessionMaxAge };
