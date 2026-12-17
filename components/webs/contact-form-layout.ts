export const contactPositions = ["full", "left", "right"] as const;
export const contactTypes = ["text", "textarea", "email", "tel", "number", "select", "checkbox", "date"] as const;
export type ContactPosition = typeof contactPositions[number];
export type ContactType = typeof contactTypes[number];
export type ContactLayoutField = {locale:string;name:string;label:string;required:boolean;position?:ContactPosition;step?:number;row?:number;type?:ContactType;options?:string[]};

/** Assign explicit slots without visually reordering saved legacy fields. */
export function contactLayout(fields: ContactLayoutField[]) {
  const taken = new Map<string,ContactPosition[]>();
  const cursor = new Map<number,number>();
  const positions = {left:0,full:0,right:1};
  const add = (step:number,row:number,position:ContactPosition) => {
    const key = `${step}/${row}`;
    const used = taken.get(key) ?? [];
    used.push(position);
    taken.set(key,used);
  };
  for (const field of fields) if (field.row !== undefined) add(field.step ?? 1,field.row,field.position ?? "full");
  return fields.map(field => {
    const step = field.step ?? 1, position = field.position ?? "full";
    let row = field.row ?? cursor.get(step) ?? 1;
    if (field.row === undefined) {
      for (;;) {
        const used = taken.get(`${step}/${row}`) ?? [];
        if (!used.includes(position) && !used.includes("full") && (position !== "full" || !used.length)) break;
        row++;
      }
      add(step,row,position);
      cursor.set(step,position === "left" ? row : row + 1);
    }
    return {...field,step,row,position};
  }).sort((a,b) => a.step - b.step || a.row - b.row || positions[a.position] - positions[b.position]);
}
