// Convert binary64 values to integer units of the least positive subnormal.
export function binaryInteger(value,bits){
 bits.setFloat64(0,value);
 const high=bits.getUint32(0),exponent=(high>>>20)&2047;
 const mantissa=(BigInt((high&1048575)+(exponent?1048576:0))<<32n)|BigInt(bits.getUint32(4));
 const units=mantissa<<BigInt(Math.max(0,exponent-1));
 return high>>>31?-units:units;
}

export function roundedBinaryRatio(total,divisor,exponent){
 if(total===0n)return {value:0};
 const absolute=total<0n?-total:total;
 let order=absolute.toString(2).length-divisor.toString(2).length;
 const below=order>=0?absolute<(divisor<<BigInt(order)):(absolute<<BigInt(-order))<divisor;
 if(below)order--;
 const shift=Math.max(order-52,-1074-exponent);
 const numerator=shift<0?absolute<<BigInt(-shift):absolute;
 const denominator=shift>0?divisor<<BigInt(shift):divisor;
 let mantissa=numerator/denominator;
 const remainder=(numerator%denominator)*2n;
 if(remainder>denominator||remainder===denominator&&(mantissa&1n))mantissa++;
 const value=Number(mantissa)*2**(shift+exponent);
 if(!Number.isFinite(value))return {value:null,reason:'NUMERIC_OVERFLOW'};
 if(!value)return {value:null,reason:'NUMERIC_UNDERFLOW'};
 return {value:total<0n?-value:value};
}

function significand(value){
 const exponent=value.toString(2).length-1;
 const shift=Math.max(0,exponent-52);
 return {exponent,value:Number(value>>BigInt(shift))/2**(exponent-shift)};
}

export function exactCorrelation(cross,xx,yy){
 if(xx===0n||yy===0n)return {value:null,reason:'CONSTANT_VARIABLE'};
 if(cross===0n)return {value:0};
 const square=cross*cross,product=xx*yy,sign=cross<0n?-1:1;
 if(square===product)return {value:sign};
 const a=significand(cross<0n?-cross:cross),x=significand(xx),y=significand(yy);
 const sum=x.exponent+y.exponent;
 const coefficient=a.value/Math.sqrt(x.value*y.value*(sum%2?2:1));
 const power=a.exponent-Math.floor(sum/2);
 if(power<=-1022){
  // Compare the squared magnitude in subnormal units to the exact halfway points.
  const scaled=square<<2148n,quotient=scaled/product;
  let lower=0n,upper=1n<<BigInt(Math.ceil(quotient.toString(2).length/2));
  while(upper-lower>1n){
   const middle=(lower+upper)>>1n;
   if(middle*middle<=quotient)lower=middle;else upper=middle;
  }
  const midpoint=2n*lower+1n,half=product*midpoint*midpoint,fourScaled=scaled*4n;
  if(fourScaled>half||fourScaled===half&&(lower&1n))lower++;
  return lower?{value:sign*Number(lower)*Number.MIN_VALUE}:{value:null,reason:'NUMERIC_UNDERFLOW'};
 }
 return {value:sign*Math.min(1,coefficient*2**power)};
}
