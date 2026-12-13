const test=require('node:test'),assert=require('node:assert/strict');
let failure;
test.before(async()=>{failure=(await import('../src/commerce/checkout.js')).checkoutFailure;});
test('the actual obsolete-server response does not blame delivery input',()=>{
 const result=failure({code:'VALIDATION_ERROR',fields:{body:"Unrecognized key(s) in object: 'recipientName', 'recipientMobile'"},message:'Please correct the highlighted fields and try again.'});
 assert.match(result.message,/outdated/);assert.deepEqual(result.fields,{});
});
test('valid field errors map to visible destination inputs',()=>{
 const result=failure({fields:{'body.recipientMobile':'Invalid mobile','deliveryPincode':'Invalid PIN'}});
 assert.deepEqual(result.fields,{recipientMobile:'Invalid mobile',deliveryPincode:'Invalid PIN'});assert.match(result.message,/highlighted delivery/);
});
test('gateway and network failures are distinct and do not invent form errors',()=>{
 assert.match(failure({code:'PAYMENT_GATEWAY_ERROR'}).message,/Razorpay/);
 assert.match(failure({code:'PAYMENT_GATEWAY_NOT_CONFIGURED'}).message,/not configured/);
 assert.equal(failure({message:'Connection lost',status:0}).message,'Connection lost');
});
