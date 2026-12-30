const { supabaseAdmin } = require('../../lib/supabase');
const { requireUser } = require('../../lib/auth');
const { sendJson, handleError } = require('../../lib/helpers');
module.exports = async (req,res)=>{
  if(req.method==='OPTIONS')return res.status(204).end();
  try{
    const auth=await requireUser(req);
    if(auth.error)return sendJson(res,auth.status,{error:auth.error});
    const [{data:rewards,error},{data:profile, error:pe}]=await Promise.all([
      supabaseAdmin.from('user_reward_ledger').select('*').eq('user_id',auth.user.id).order('created_at',{ascending:false}),
      supabaseAdmin.from('profiles').select('full_name,whatsapp_number').eq('id',auth.user.id).single()
    ]);
    if(error)throw error;if(pe)throw pe;
    return sendJson(res,200,{success:true,rewards:rewards||[],profile_complete:!!(profile.full_name&&profile.whatsapp_number)});
  }catch(e){return handleError(res,e);}
};
