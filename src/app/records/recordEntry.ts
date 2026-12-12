export interface RecordBeat {
  bpm: number;
  offset: number;
}

export interface RecordEntry {
  kind?: 'track';
  id: string;
  youtubeId: string;
  title: string;
  artist: string;
  note: string;
  visibility?: 'public' | 'private';
  imgId?: string;
  folderId?: string;
  beat?: RecordBeat;
  authorId: string;
  date: string;
}

export interface RecordFolder {
  kind: 'folder';
  // 이전 보관함 화면이 열려 있을 때도 검색에 필요한 필드는 문자열로 유지한다.
  artist: '';
  note: '';
  id: string;
  title: string;
  authorId: string;
  date: string;
}

export type RecordCollectionItem = RecordEntry | RecordFolder;
