// Preserve the exact source labels and IDs. Errors contain only structural metadata.
export function parseBackupInventory(data:unknown):{source_plot_id:string;plot_no_raw:string;source_ordinal:number}[]{
 if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Inventory response is not an object");
 const {id,kide}=data as Record<string,unknown>;
 if(!Array.isArray(id)||!Array.isArray(kide))throw new Error("Inventory ID or label array missing");
 if(id.length!==kide.length)throw new Error("Inventory array length mismatch ("+id.length+"/"+kide.length+")");
 if(id.length===0)throw new Error("Inventory contains zero source features; availability unconfirmed");
 if(id.length>10000)throw new Error("Inventory exceeds 10000-feature safety limit ("+id.length+")");
 const seen=new Set<string>();
 return id.map((value:unknown,i:number)=>{
  const label:unknown=kide[i];
  if(typeof value!=="string"||!value||value.length>128)throw new Error("Invalid source feature ID at ordinal "+(i+1));
  if(typeof label!=="string"||label.length>128)throw new Error("Invalid source feature label at ordinal "+(i+1));
  if(seen.has(value))throw new Error("Duplicate source feature ID at ordinal "+(i+1));
  seen.add(value);
  return {source_plot_id:value,plot_no_raw:label,source_ordinal:i+1};
 });
}
