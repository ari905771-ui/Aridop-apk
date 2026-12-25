export type TabId = 'about' | 'portfolio' | 'blog' | 'studio' | 'files' | 'gmail' | 'popgame' | 'arievideo' | 'releases' | 'plugins' | 'contact';

export type PluginCategory =
  | 'game-update'
  | 'skill-ai'
  | 'plugin-app'
  | 'github-action'
  | 'blender-addon';

export interface PluginSkillEntry {
  id: string;
  name: string;
  slug: string;
  version: string;
  category: PluginCategory;
  description: string;
  sourceFileName: string;
  content: string;
  format: 'json' | 'yaml' | 'markdown' | 'code';
  githubRepo?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FreeTimeState {
  expiresAtMs: number;
  lastActivatedDay: string;
  activationsUsed: number;
}

export interface ReleaseItem {
  id: string;
  version: string;
  title: string;
  changelog: string[];
  apkUrl: string;
  zipUrl: string;
  date: string;
  author: string;
  isStable: boolean;
  downloadsCount: number;
}

export type ThemeAccent = 'cobalt' | 'emerald' | 'amber' | 'rose';

export type BackgroundMode = 'obsidian' | 'earth' | 'aurora' | 'grid' | 'photo';

export interface BackgroundSettings {
  mode: BackgroundMode;
  earthSpeed: number;
  opacity: number;
  earthPhotoUrl: string | null;
  customPhotoUrl: string | null;
  photoRotateGlobe: boolean;
}

import type { PurchasableItemId } from './data/cobySkills';

export interface CatalogItem {
  id: string;
  title: string;
  category: string;
  price: string;
  summary: string;
  highlights: string[];
  skillId?: PurchasableItemId;
}

export interface SocialLinks {
  instagram: string;
  telegram: string;
}

export interface UserProfile {
  siteName: string;
  name: string;
  profession: string;
  title: string;
  bio: string;
  avatar: string;
  email: string;
  location: string;
  cvFileId: string | null;
  socials: SocialLinks;
}

export interface Project {
  id: string;
  title: string;
  category: string;
  year: string;
  description: string;
  image: string;
  tags: string[];
  link: string;
  attachedFileId?: string;
}

export interface BlogPost {
  id: string;
  title: string;
  date: string;
  readTime: string;
  category: string;
  excerpt: string;
  content: string;
}

export type FileKind = 'image' | 'document' | 'pdf' | 'archive' | 'other';

export interface UploadedFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: FileKind;
  uploadedAt: string;
  dataUrl: string;
  textPreview?: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  sentAt: string;
}
