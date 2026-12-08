import { createContext, useContext } from 'react';
import type { Role, SessionUser } from '../../shared/types';

export const STAFF: Role[] = ['Administrator', 'Officer'];
export const ADMIN: Role[] = ['Administrator'];
export const ALL: Role[] = ['Administrator', 'Officer', 'Manager'];

export interface Session {
  user: SessionUser;
  setUser: (u: SessionUser) => void;
  logout: () => void;
  can: (roles: Role[]) => boolean;
}

export const SessionContext = createContext<Session>(null as unknown as Session);
export const useSession = () => useContext(SessionContext);
