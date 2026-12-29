const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');
module.exports=async(req,res)=>{if(req.method!=='GET')return sendJson(res,405,{error:'Method not allowed'});try{const auth=await requireUser(req);if(auth.error)return sendJson(res,auth.status,{error:auth.error});const {data,error}=await supabaseAdmin.from('support_channels').select('id,channel,label,contact_value').eq('is_active',true).order('sort_order');if(error)throw error;return sendJson(res,200,{success:true,channels:data||[]});}catch(e){return handleError(res,e);}};
