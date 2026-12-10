export interface HealthResponse {
  status: "ok";
  timestamp: string;
}

export const APP_ROLES = ["ADMIN", "BARBER", "CLIENT"] as const;

export type AppRole = (typeof APP_ROLES)[number];

export interface AuthUser {
  id: string;
  username: string | null;
  name: string;
  role: AppRole;
}

export interface AuthResponse {
  user: AuthUser;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
