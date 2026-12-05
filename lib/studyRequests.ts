/** Transport context only; never added to research records or shared URLs. */
export type StudyRequest = {
  view: "dashboard" | "innovations";
  query: string;
  revision: string;
};

export type StudyDetailRequest = StudyRequest & { id: string };
