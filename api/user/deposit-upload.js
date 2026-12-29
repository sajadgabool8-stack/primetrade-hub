const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError, parseJsonBody } = require('../../lib/helpers');
module.exports = async (req,res)=>{
 if(req.method==='OPTIONS')return res.status(204).end();if(req.method!=='POST')return sendJson(res,405,{error:'Method not allowed'});
 try{const auth=await requireUser(req);if(auth.error)return sendJson(res,auth.status,{error:auth.error});const b=await parseJsonBody(req, 3.2 * 1024 * 1024);const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.file_data||''));if(!match)return sendJson(res,400,{error:'Upload a JPG, PNG or WEBP image'});const buffer=Buffer.from(match[2],'base64');if(buffer.length>2*1024*1024)return sendJson(res,413,{error:'Screenshot must be 3 MB or smaller'});const ext=match[1].split('/')[1].replace('jpeg','jpg');const path=`${auth.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;const {error}=await supabaseAdmin.storage.from('deposit-proofs').upload(path,buffer,{contentType:match[1],upsert:false});if(error)throw error;return sendJson(res,201,{success:true,path});}catch(e){return handleError(res,e,'Screenshot upload failed');}
};
