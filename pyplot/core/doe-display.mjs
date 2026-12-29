const twoDecimals=new Intl.NumberFormat('en-US',{maximumFractionDigits:2,useGrouping:false});
const fixedTwoDecimals=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false});

function formatNumber(value,formatter){
 if(!Number.isFinite(value))return '—';
 const text=formatter.format(value);
 return Number(text)===0?text.replace('-',''):text;
}

export const doeNumberText=value=>formatNumber(value,twoDecimals);
export const doeReportNumber=value=>formatNumber(value,fixedTwoDecimals);

export const doeDisplayText=value=>typeof value==='number'?doeNumberText(value):String(value);

export const DOE_TICK_FORMAT='.2~f';
