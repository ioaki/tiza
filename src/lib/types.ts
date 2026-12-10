export type Doc = {
  id: string;
  title: string;
  subject: string | null;
  grade: string | null;
  content: string;
  version: number;
  forked_from: string | null;
  updated_at: string;
};

export type Msg = {
  id: string;
  role: "user" | "assistant";
  text: string;
  document_id: string | null;
  created_at: string;
};

export type Post = {
  id: string;
  owner: string;
  author_name: string;
  school: string | null;
  city: string | null;
  title: string;
  subject: string | null;
  grade: string | null;
  content: string;
  uses: number;
  created_at: string;
};
