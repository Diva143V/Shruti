export interface AuthUser {
  id: string;
  username: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user: AuthUser | null;
  authEnabled: boolean;
}

export interface ProfileBookProgressItem {
  bookId: string;
  title: string;
  author: string;
  source: "sample" | "upload";
  currentPage: number;
  totalPages: number;
  completed: boolean;
  updatedAt: string;
}

export interface ProfileStatsResponse {
  user: AuthUser;
  memberSince: string | null;
  stats: {
    booksCompleted: number;
    booksInProgress: number;
    uploadedBooks: number;
    savedDebates: number;
    totalPagesRead: number;
  };
  completedBooks: ProfileBookProgressItem[];
  inProgressBooks: ProfileBookProgressItem[];
}

export interface SarvamKeyStatus {
  configured: boolean;
  source: "session" | "env" | "none";
  masked?: string;
}
