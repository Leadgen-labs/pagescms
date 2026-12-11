"use client";

import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/language-context";
import { contactLayout, contactPositions, contactTypes, type ContactLayoutField, type ContactPosition, type ContactType } from "./contact-form-layout";

type NewSlot = {step:number;row:number;position:ContactPosition};
const fixed = (name:string) => name === "email" || name === "zprava";
const selectClass = "min-h-9 w-full rounded-md border bg-background px-2.5 text-sm";
const labelClass = "block space-y-1 text-sm font-medium";

export function ContactFormBuilder({fields,onChange,locale,names,busy}: {
  fields:ContactLayoutField[]; onChange:(fields:ContactLayoutField[])=>void;
  locale:string; names:Record<string,string>; busy:boolean;
}) {
  const {t} = useLanguage();
  const id = useId();
  const inspector = useRef<HTMLElement>(null);
  const layout = contactLayout(fields);
  const [pickedStep,setPickedStep] = useState(1);
  const [emptySteps,setEmptySteps] = useState<number[]>([]);
  const [selected,setSelected] = useState<string|null>(null);
  const [creating,setCreating] = useState<NewSlot|null>(null);
  const [newName,setNewName] = useState("");
  const [newPreset,setNewPreset] = useState("custom");
  const [newType,setNewType] = useState<ContactType>("text");
  const [mobile,setMobile] = useState(false);
  const steps = [...new Set([...layout.map(field=>field.step),...emptySteps])].sort((a,b)=>a-b);
  if (!steps.length) steps.push(1);
  const active = steps.includes(pickedStep) ? pickedStep : steps[0]!;
  const rows = [...new Set(layout.filter(field=>field.step===active).map(field=>field.row))];
  const selectedField = layout.find(field=>field.name===selected);
  const availablePresets = Object.keys(names).filter(name=>!fields.some(field=>field.name===name));
  const positionLabels = {full:t("Celá šířka","Full width"),left:t("Vlevo","Left"),right:t("Vpravo","Right")};
  const typeLabels:Record<ContactType,string> = {text:t("Krátký text","Short text"),textarea:t("Dlouhý text","Long text"),email:t("E-mail","Email"),tel:t("Telefon","Phone"),number:t("Číslo","Number"),select:t("Výběr z možností","Select from options"),checkbox:t("Zaškrtávací pole","Checkbox"),date:t("Datum","Date")};
  const fieldLabel = (field:ContactLayoutField) => field.label || names[field.name] || t("Bez názvu","Untitled field");
  const within = (step:number) => layout.filter(field=>field.step===step);
  const nextRow = (step:number) => Math.max(0,...within(step).map(field=>field.row))+1;
  function changeLayout(next:ContactLayoutField[]) {
    const rowsByStep = new Map<number,number[]>();
    for (const field of contactLayout(next)) {
      const rows = rowsByStep.get(field.step) ?? [];
      if (!rows.includes(field.row)) rows.push(field.row);
      rowsByStep.set(field.step,rows);
    }
    onChange(contactLayout(next).map(field=>({...field,row:rowsByStep.get(field.step)!.indexOf(field.row)+1})));
    setEmptySteps(previous=>previous.filter(step=>!rowsByStep.has(step)));
  }
  function available(step:number,row:number,position:ContactPosition,except?:string) {
    return !within(step).some(field=>field.name !== except && field.row===row && (position==="full" || field.position==="full" || field.position===position));
  }
  function choose(step:number) { setPickedStep(step);setSelected(null);setCreating(null); }
  function focusInspector() {
    requestAnimationFrame(()=>inspector.current?.querySelector<HTMLElement>("input:not([type=checkbox]),select")?.focus());
  }
  function create(slot:NewSlot) {
    setSelected(null);setCreating(slot);setNewPreset("custom");setNewType("text");setNewName("");
    focusInspector();
  }
  function add() {
    if (!creating || fields.length >= 50 || !available(creating.step,creating.row,creating.position)) return;
    const custom = newPreset === "custom";
    if (custom ? !newName.trim() : !availablePresets.includes(newPreset)) return;
    const name = custom ? `custom_f${crypto.randomUUID().replaceAll("-", "")}` : newPreset;
    changeLayout([...layout,{...creating,locale,name,required:fixed(name),label:custom?newName.trim():names[name],...(custom?{type:newType,...(newType==="select"?{options:[]}: {})}:{})}]);
    setCreating(null);setSelected(name);
  }
  function patch(changes:Partial<ContactLayoutField>) {
    if (!selectedField) return;
    const next={...selectedField,...changes};
    if (!available(next.step,next.row,next.position,selectedField.name)) return;
    changeLayout(layout.map(field=>field.name===next.name?next:field));
    if (next.step !== active) setPickedStep(next.step);
  }
  function removeStep() {
    if (within(active).length || steps.length<=1) return;
    setEmptySteps(emptySteps.filter(step=>step!==active));
    choose(steps.find(step=>step!==active)??1);
  }
  function moveRow(row:number,target:number) {
    changeLayout(layout.map(field=>field.step !== active ? field
      : field.row === row ? {...field,row:target} : field.row === target ? {...field,row} : field));
  }
  const slot = (row:number,position:ContactPosition,field?:ReturnType<typeof contactLayout>[number]) => <div data-contact-slot={position} className="min-w-0 space-y-1.5">
    <p className="text-[0.7rem] font-medium text-muted-foreground">{positionLabels[position]}</p>
    {field ? <button type="button" className={`min-h-11 w-full rounded-md border px-3 py-2 text-start text-sm font-medium break-words hover:bg-muted/50 ${selected===field.name ? "border-primary bg-primary/5" : "bg-background"}`}
      aria-pressed={selected===field.name} onClick={()=>{setCreating(null);setSelected(field.name);focusInspector();}}>{fieldLabel(field)}{field.required && <span className="text-muted-foreground"> *</span>}</button>
      : <Button type="button" variant="outline" size="sm" disabled={fields.length>=50} className="min-h-11 w-full justify-start" onClick={()=>create({step:active,row,position})}><Plus aria-hidden="true" />{t("Přidat pole","Add field")}</Button>}
  </div>;

  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("Kroky formuláře","Form steps")}>
      {steps.map((step,index)=><Button key={step} type="button" size="sm" variant={step===active?"secondary":"ghost"} aria-pressed={step===active} onClick={()=>choose(step)}>{t("Krok","Step")} {index+1}</Button>)}
      <Button type="button" size="sm" variant="outline" disabled={Math.max(...steps)>=50} onClick={()=>{const added=Math.max(...steps)+1;setEmptySteps([...emptySteps,added]);choose(added);}}><Plus aria-hidden="true" />{t("Přidat krok","Add step")}</Button>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <section className="min-w-0 space-y-3" aria-label={t("Řádky aktuálního kroku","Rows in this step")}>
        {!rows.length && <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("Prázdný krok se na webu nezobrazí.","An empty step is not shown on the website.")}</div>}
        {rows.map((row,index)=>{
          const contents=within(active).filter(field=>field.row===row);
          const full=contents.find(field=>field.position==="full");
          const left=contents.find(field=>field.position==="left");
          const right=contents.find(field=>field.position==="right");
          return <div key={row} data-contact-row={row} className="space-y-2 rounded-lg border bg-card p-3">
            <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{index+1}. {t("řádek","row")}</h3>
              <div className="flex items-center gap-1">
                {left&&right&&<Button type="button" size="xs" variant="ghost" onClick={()=>changeLayout(layout.map(field=>field.name===left.name?{...field,position:"right"}:field.name===right.name?{...field,position:"left"}:field))}><ArrowDownUp aria-hidden="true" />{t("Prohodit","Swap")}</Button>}
                {rows.length>1&&<>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Posunout řádek nahoru","Move row up")} title={t("Posunout řádek nahoru","Move row up")} disabled={index===0} onClick={()=>moveRow(row,rows[index-1]!)}><ArrowUp aria-hidden="true" /></Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Posunout řádek dolů","Move row down")} title={t("Posunout řádek dolů","Move row down")} disabled={index===rows.length-1} onClick={()=>moveRow(row,rows[index+1]!)}><ArrowDown aria-hidden="true" /></Button>
                </>}
              </div>
            </div>
            {full ? slot(row,"full",full) : <div className="grid grid-cols-2 gap-3">{slot(row,"left",left)}{slot(row,"right",right)}</div>}
          </div>;
        })}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={fields.length>=50} onClick={()=>create({step:active,row:nextRow(active),position:"full"})}><Plus aria-hidden="true" />{t("Přidat řádek","Add row")}</Button>
          {!rows.length&&steps.length>1&&<Button type="button" size="sm" variant="ghost" onClick={removeStep}>{t("Odebrat prázdný krok","Remove empty step")}</Button>}
        </div>
      </section>
      <section ref={inspector} className="min-w-0 space-y-4 rounded-lg border bg-card p-4 lg:sticky lg:top-20" aria-labelledby={id}>
        {creating ? <>
          <h2 id={id} className="text-sm font-semibold">{t("Přidat pole","Add field")}</h2>
          {!!availablePresets.length && <label className={labelClass}>{t("Pole","Field")}<select className={selectClass} value={newPreset} onChange={event=>setNewPreset(event.target.value)}>
            <option value="custom">{t("Vlastní pole","Custom field")}</option>
            {availablePresets.map(key=><option key={key} value={key}>{names[key]}</option>)}
          </select></label>}
          {newPreset==="custom"&&<>
            <label className={labelClass}>{t("Popisek pole","Field label")}<Input value={newName} maxLength={80} onChange={event=>setNewName(event.target.value)} /></label>
            <label className={labelClass}>{t("Typ pole","Field type")}<select className={selectClass} value={newType} onChange={event=>setNewType(event.target.value as ContactType)}>{contactTypes.map(type=><option key={type} value={type}>{typeLabels[type]}</option>)}</select></label>
          </>}
          <label className={labelClass}>{t("Umístění","Placement")}<select className={selectClass} value={creating.position} onChange={event=>setCreating({...creating,position:event.target.value as ContactPosition})}>{contactPositions.map(position=><option key={position} value={position} disabled={!available(creating.step,creating.row,position)}>{positionLabels[position]}</option>)}</select></label>
          <div className="flex flex-wrap gap-2"><Button size="sm" type="button" onClick={add} disabled={newPreset==="custom"&&!newName.trim()}>{t("Přidat pole","Add field")}</Button><Button size="sm" type="button" variant="ghost" onClick={()=>setCreating(null)}>{t("Zrušit","Cancel")}</Button></div>
        </> : selectedField ? <>
          <h2 id={id} className="text-sm font-semibold">{t("Upravit pole","Edit field")} · {fieldLabel(selectedField)}</h2>
          <label className={labelClass}>{t("Popisek pole","Field label")}<Input value={selectedField.label} maxLength={80} onChange={event=>patch({label:event.target.value})} /></label>
          {selectedField.type&&<label className={labelClass}>{t("Typ pole","Field type")}<select className={selectClass} value={selectedField.type} onChange={event=>{const type=event.target.value as ContactType;patch({type,options:type==="select"?selectedField.options??[]:undefined});}}>{contactTypes.map(type=><option key={type} value={type}>{typeLabels[type]}</option>)}</select></label>}
          {selectedField.type==="select"&&<label className={labelClass}>{t("Možnosti výběru (jedna na řádek)","Choices (one per line)")}<Textarea rows={3} value={(selectedField.options??[]).join("\n")} onChange={event=>patch({options:event.target.value.split("\n")})} /></label>}
          <div className="grid grid-cols-2 gap-2">
            <label className={labelClass}>{t("Krok","Step")}<select className={selectClass} value={selectedField.step} onChange={event=>{const step=Number(event.target.value);if(step!==selectedField.step)patch({step,row:nextRow(step)});}}>{steps.map((step,index)=><option key={step} value={step}>{index+1}</option>)}</select></label>
            <label className={labelClass}>{t("Řádek","Row")}<select className={selectClass} value={selectedField.row} onChange={event=>patch({row:Number(event.target.value)})}>{[...rows,nextRow(active)].map((row,index)=><option key={row} value={row} disabled={!available(active,row,selectedField.position,selectedField.name)}>{index+1}</option>)}</select></label>
          </div>
          <label className={labelClass}>{t("Umístění","Placement")}<select className={selectClass} value={selectedField.position} onChange={event=>patch({position:event.target.value as ContactPosition})}>{contactPositions.map(position=><option key={position} value={position} disabled={!available(selectedField.step,selectedField.row,position,selectedField.name)}>{positionLabels[position]}</option>)}</select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedField.required} disabled={fixed(selectedField.name)} onChange={event=>patch({required:event.target.checked})} />{t("Povinné","Required")}</label>
          <div className="flex flex-wrap justify-between gap-2">
            {!fixed(selectedField.name)&&<Button type="button" size="sm" variant="ghost" onClick={()=>{changeLayout(layout.filter(field=>field.name!==selectedField.name));setSelected(null);}}><Trash2 aria-hidden="true" />{t("Odebrat pole","Remove field")}</Button>}
            <Button type="button" size="sm" variant="outline" className="ms-auto" onClick={()=>setSelected(null)}>{t("Hotovo","Done")}</Button>
          </div>
        </> : <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={id} className="text-sm font-semibold">{t("Náhled kroku","Step preview")}</h2>
            <div className="flex gap-1" role="group" aria-label={t("Velikost náhledu","Preview size")}>
              <Button type="button" size="xs" variant={!mobile?"secondary":"ghost"} aria-pressed={!mobile} onClick={()=>setMobile(false)}>{t("Počítač","Desktop")}</Button>
              <Button type="button" size="xs" variant={mobile?"secondary":"ghost"} aria-pressed={mobile} onClick={()=>setMobile(true)}>{t("Mobil","Mobile")}</Button>
            </div>
          </div>
          <div data-contact-preview={mobile ? "mobile" : "desktop"} className="grid gap-3">
            {rows.map(row=><div key={row} className={`grid gap-3 ${mobile?"grid-cols-1":"grid-cols-2"}`}>
              {within(active).filter(field=>field.row===row).map(field=><div key={field.name} data-preview-field={field.name} data-position={field.position} className={`min-w-0 ${mobile ? "" : field.position==="left" ? "col-start-1" : field.position==="right" ? "col-start-2" : "col-span-2"}`}>
                <p className="mb-1.5 break-words text-xs font-medium">{fieldLabel(field)}{field.required ? " *" : ""}</p>
                <div aria-hidden="true" className={`rounded-md border bg-background ${field.type==="textarea"||field.name==="zprava" ? "h-16" : field.type==="checkbox"?"size-4":"h-9"}`} />
              </div>)}
            </div>)}
          </div>
          {rows.length>0&&<span className="inline-block rounded-md bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">{active===steps.at(-1)?t("Odeslat","Send"):t("Pokračovat","Continue")}</span>}
        </>}
      </section>
    </div>
  </fieldset>;
}
