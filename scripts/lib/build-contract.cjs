function exactlyOne(source,token,label=token){
 const count=source.split(token).length-1;
 if(!token||count!==1)throw Error(`Build contract: ${label} must occur exactly once (found ${count})`);
 return source.indexOf(token);
}
function replaceOne(source,token,replacement,label){
 const index=exactlyOne(source,token,label);
 return source.slice(0,index)+replacement+source.slice(index+token.length);
}
function replaceBlock(source,name,body){
 const begin='// BEGIN GENERATED '+name,end='// END GENERATED '+name;
 const first=exactlyOne(source,begin),last=exactlyOne(source,end);
 if(last<=first||first>0&&source[first-1]!=='\n'||last>0&&source[last-1]!=='\n'||source[first+begin.length]!=='\n'||last+end.length<source.length&&source[last+end.length]!=='\n')throw Error('Build contract: invalid '+name+' marker order/boundary');
 return source.slice(0,first)+begin+'\n'+body+'\n'+end+source.slice(last+end.length);
}
module.exports={exactlyOne,replaceOne,replaceBlock};
