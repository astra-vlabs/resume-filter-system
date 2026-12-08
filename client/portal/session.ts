import { createContext, useContext } from 'react';
import type { PortalAccount } from '../../shared/types';

export interface PortalSession {
  account: PortalAccount | null;
  setAccount: (a: PortalAccount) => void;
  signIn: (token: string, a: PortalAccount, next?: string) => void;
  signOut: () => void;
}

export const PortalContext = createContext<PortalSession>(null as unknown as PortalSession);
export const usePortal = () => useContext(PortalContext);
